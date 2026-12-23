import type { DB } from "@kaelenb/retropuck-db";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import type { LeaderBoards, LeaderTable } from "./routes/leader-views.ts";
import { createTestDatabase } from "./test-db.ts";

const baseUrl = process.env.DATABASE_URL;
const KEY = "test-admin-key";
const AUTH = { Authorization: `Bearer ${KEY}` };
const S1 = 20222023;
const S2 = 20232024;
const HAR = 1;
const BAY = 2;
const CENTER = 101; // HAR both seasons, the scorer
const WING = 102; // HAR S2, then BAY S2 (traded)
const DMAN = 103; // BAY S2
const GOALIE = 201; // HAR S2

describe.skipIf(baseUrl === undefined)("leaders", () => {
  let db: Kysely<DB>;
  let drop: () => Promise<void> = () => Promise.resolve();
  const get = async (path: string) => {
    const res = await createApp(db, { adminKey: KEY }).request(path, { headers: AUTH });
    return { status: res.status, body: (await res.json()) as unknown };
  };

  beforeAll(async () => {
    const t = await createTestDatabase(baseUrl ?? "");
    drop = t.drop;
    db = createDb(t.url);
    await db
      .insertInto("nhl.season")
      .values([{ season_id: S1 }, { season_id: S2 }])
      .execute();
    await db
      .insertInto("nhl.team")
      .values([
        { team_id: HAR, full_name: "Harbor City Comets" },
        { team_id: BAY, full_name: "Bayport Lumberjacks" },
      ])
      .execute();
    await db
      .insertInto("nhl.team_season")
      .values(
        [S1, S2].flatMap((s) => [
          { team_id: HAR, season_id: s, abbrev: "HAR" },
          { team_id: BAY, season_id: s, abbrev: "BAY" },
        ]),
      )
      .execute();
    await db
      .insertInto("nhl.player")
      .values([
        { player_id: CENTER, first_name: "Avery", last_name: "Lund", position: "C" },
        { player_id: WING, first_name: "Blake", last_name: "Moreau", position: "R" },
        { player_id: DMAN, first_name: "Casey", last_name: "Okafor", position: "D" },
        { player_id: GOALIE, first_name: "Drew", last_name: "Pell", position: "G" },
      ])
      .execute();
    const game = (
      id: number,
      season: number,
      home: number,
      away: number,
      hs: number,
      as: number,
    ) => ({
      game_id: id,
      season_id: season,
      game_type: 2,
      game_date: new Date(`${String(Math.floor(season / 10000))}-11-01`),
      game_state: "OFF",
      home_team_id: home,
      away_team_id: away,
      home_score: hs,
      away_score: as,
      last_period_type: "REG",
    });
    await db
      .insertInto("nhl.game")
      .values([
        game(1, S1, HAR, BAY, 3, 1),
        game(2, S2, HAR, BAY, 4, 2),
        game(3, S2, BAY, HAR, 5, 1),
      ])
      .execute();
    const sk = (
      game_id: number,
      player_id: number,
      team_id: number,
      goals: number,
      assists: number,
      shots: number,
    ) => ({
      game_id,
      player_id,
      team_id,
      goals,
      assists,
      points: goals + assists,
      shots,
      plus_minus: goals - 1,
      toi_seconds: 1000 + 100 * goals,
    });
    await db
      .insertInto("nhl.skater_game_stats")
      .values([
        sk(1, CENTER, HAR, 3, 0, 6),
        sk(2, CENTER, HAR, 2, 1, 5),
        sk(3, CENTER, HAR, 0, 1, 2),
        sk(2, WING, HAR, 1, 0, 2),
        sk(3, WING, BAY, 2, 2, 3),
        sk(3, DMAN, BAY, 1, 1, 1),
      ])
      .execute();
    await db
      .insertInto("nhl.goalie_game_stats")
      .values([
        {
          game_id: 2,
          player_id: GOALIE,
          team_id: HAR,
          starter: true,
          decision: "W",
          shots_against: 30,
          saves: 28,
          goals_against: 2,
          toi_seconds: 3600,
        },
        {
          game_id: 3,
          player_id: GOALIE,
          team_id: HAR,
          starter: true,
          decision: "L",
          shots_against: 20,
          saves: 15,
          goals_against: 5,
          toi_seconds: 3600,
        },
      ])
      .execute();
    await db
      .insertInto("nst.skater_season_individual")
      .values({
        season_id: S2,
        game_type: 2,
        situation: "all",
        player_id: CENTER,
        player_name: "Avery Lund",
        teams: "HAR",
        ixg: 2.46,
        faceoffs_won: 30,
        faceoffs_lost: 20,
      })
      .execute();
    await db
      .insertInto("nst.goalie_season")
      .values({
        season_id: S2,
        game_type: 2,
        situation: "all",
        player_id: GOALIE,
        player_name: "Drew Pell",
        teams: "HAR",
        xg_against: 8.4,
        goals_against: 7,
        // NST stores goalie percentages as 0-1.
        hdsv_pct: 0.8125,
        hd_saves: 13,
        hd_shots_against: 16,
      })
      .execute();
    for (const v of [
      "skater_season",
      "goalie_season",
      "team_season",
      "skater_analytics",
      "goalie_analytics",
      "team_analytics",
    ]) {
      await sql`refresh materialized view ${sql.raw(`mart.${v}`)}`.execute(db);
    }
  }, 120_000);

  afterAll(async () => {
    await db.destroy();
    await drop();
  });

  const board = (b: LeaderBoards, key: string) =>
    (b.boards.find((x) => x.key === key)?.rows ?? []).map((r) => [
      r.rank,
      r.line.name,
      r.line.values[key],
    ]);

  test("season boards rank skaters across teams and add NST columns", async () => {
    const { status, body } = await get(`/leaders/skaters?season=${String(S2)}`);
    expect(status).toBe(200);
    const b = body as LeaderBoards;
    expect(b.minGp).toBe(1);
    expect(board(b, "points")).toEqual([
      [1, "Blake Moreau", 5],
      [2, "Avery Lund", 4],
      [3, "Casey Okafor", 2],
    ]);
    const wing = b.boards.find((x) => x.key === "points")?.rows[0]?.line;
    expect(wing?.teams).toBe("BAY, HAR");
    expect(board(b, "ixg")).toEqual([[1, "Avery Lund", 2.5]]);
    expect(board(b, "faceoffPct")).toEqual([[1, "Avery Lund", 60]]);
    // No hits recorded: the category is left out rather than shown empty.
    expect(b.boards.some((x) => x.key === "hits")).toBe(false);
  });

  test("position filter and minimum games", async () => {
    const d = (await get(`/leaders/skaters?season=${String(S2)}&pos=D`)).body as LeaderBoards;
    expect(board(d, "points").map((r) => r[1])).toEqual(["Casey Okafor"]);
    const q = (await get(`/leaders/skaters/pointsPerGame?season=${String(S2)}&minGp=2`))
      .body as LeaderTable;
    expect(q.total).toBe(2);
    expect(q.rows.map((r) => [r.line.name, r.line.values.pointsPerGame])).toEqual([
      ["Blake Moreau", 2.5],
      ["Avery Lund", 2],
    ]);
  });

  test("team season boards count only that team's games, without NST", async () => {
    const b = (await get(`/leaders/skaters?season=${String(S2)}&team=${String(HAR)}`))
      .body as LeaderBoards;
    expect(board(b, "points")).toEqual([
      [1, "Avery Lund", 4],
      [2, "Blake Moreau", 1],
    ]);
    expect(b.boards.some((x) => x.key === "ixg")).toBe(false);
  });

  test("franchise career and single-season spans", async () => {
    const career = (await get(`/leaders/skaters/goals?span=career&team=${String(HAR)}`))
      .body as LeaderTable;
    expect(career.rows.map((r) => [r.line.name, r.line.values.goals, r.line.seasonId])).toEqual([
      ["Avery Lund", 5, null],
      ["Blake Moreau", 1, null],
    ]);
    const single = (await get(`/leaders/skaters/goals?span=single&team=${String(HAR)}`))
      .body as LeaderTable;
    expect(single.rows.map((r) => [r.line.values.goals, r.line.seasonId])).toEqual([
      [3, S1],
      [2, S2],
      [1, S2],
    ]);
    const teams = (await get(`/leaders/teams/goalDiff?span=single&team=${String(HAR)}`))
      .body as LeaderTable;
    expect(teams.rows.map((r) => [r.line.seasonId, r.line.values.goalDiff])).toEqual([
      [S1, 2],
      [S2, -2],
    ]);
  });

  test("goalies: save %, GAA and NST goals saved above expected", async () => {
    const b = (await get(`/leaders/goalies?season=${String(S2)}`)).body as LeaderBoards;
    expect(board(b, "svPct")).toEqual([[1, "Drew Pell", 0.86]]);
    expect(board(b, "gaa")).toEqual([[1, "Drew Pell", 3.5]]);
    expect(board(b, "gsax")).toEqual([[1, "Drew Pell", 1.4]]);
    expect(board(b, "hdsvPct")).toEqual([[1, "Drew Pell", 0.813]]);
    expect(board(b, "qualityStartPct")).toEqual([[1, "Drew Pell", 50]]);
  });

  test("teams: one season ranked by points %", async () => {
    const t = (await get(`/leaders/teams/pointPct?season=${String(S2)}&limit=all`))
      .body as LeaderTable;
    expect(t.rows.map((r) => [r.rank, r.line.teams, r.line.values.pointPct])).toEqual([
      [1, "BAY", 0.5],
      [1, "HAR", 0.5],
    ]);
    expect(t.columns).not.toContain("cfPct");
  });

  test("rejects bad combinations and unknown stats", async () => {
    expect((await get("/leaders/skaters")).status).toBe(400);
    expect((await get("/leaders/skaters?span=career")).status).toBe(400);
    expect((await get(`/leaders/teams?span=career&team=${String(HAR)}`)).status).toBe(400);
    expect((await get(`/leaders/goalies?season=${String(S2)}&pos=F`)).status).toBe(400);
    expect((await get(`/leaders/skaters/nope?season=${String(S2)}`)).status).toBe(404);
    expect((await get(`/leaders/coaches?season=${String(S2)}`)).status).toBe(400);
  });
});
