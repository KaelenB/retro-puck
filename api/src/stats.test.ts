import type { DB } from "@kaelenb/retropuck-db";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import type {
  PlayerDetail,
  PlayerHit,
  SeasonDetail,
  SeasonSummary,
  TeamDetail,
  TeamRoster,
  TeamSummary,
} from "./routes/views.ts";
import { createTestDatabase } from "./test-db.ts";

const baseUrl = process.env.DATABASE_URL;
const KEY = "test-admin-key";
const AUTH = { Authorization: `Bearer ${KEY}` };
const SEASON = 20232024;
const TOR = 10;
const EDM = 22;
const MCDAVID = 8478402;
const SKINNER = 8479973;
const MARNER = 8478483;

describe.skipIf(baseUrl === undefined)("seasons, teams and players", () => {
  let db: Kysely<DB>;
  let drop: () => Promise<void> = () => Promise.resolve();
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- typed JSON reads in tests
  const get = async <T>(path: string): Promise<{ status: number; body: T }> => {
    const res = await createApp(db, { adminKey: KEY }).request(path, { headers: AUTH });
    return { status: res.status, body: (await res.json()) as T };
  };

  beforeAll(async () => {
    const t = await createTestDatabase(baseUrl ?? "");
    drop = t.drop;
    db = createDb(t.url);
    await db
      .insertInto("nhl.season")
      .values({ season_id: SEASON, regular_season_games: 82 })
      .execute();
    await db
      .insertInto("nhl.team")
      .values([
        { team_id: TOR, full_name: "Toronto Maple Leafs" },
        { team_id: EDM, full_name: "Edmonton Oilers" },
      ])
      .execute();
    await db
      .insertInto("nhl.team_season")
      .values([
        { team_id: TOR, season_id: SEASON, abbrev: "TOR", division: "Atlantic" },
        { team_id: EDM, season_id: SEASON, abbrev: "EDM", division: "Pacific" },
      ])
      .execute();
    await db
      .insertInto("nhl.player")
      .values([
        { player_id: MCDAVID, first_name: "Connor", last_name: "McDavid", position: "C" },
        { player_id: MARNER, first_name: "Mitch", last_name: "Marner", position: "R" },
        { player_id: SKINNER, first_name: "Stuart", last_name: "Skinner", position: "G" },
      ])
      .execute();
    const game = (
      id: number,
      home: number,
      away: number,
      hs: number,
      as: number,
      last = "REG",
    ) => ({
      game_id: id,
      season_id: SEASON,
      game_type: 2,
      game_date: new Date("2024-01-01"),
      game_state: "OFF",
      home_team_id: home,
      away_team_id: away,
      home_score: hs,
      away_score: as,
      last_period_type: last,
    });
    // EDM wins in regulation, then TOR wins in OT (EDM gets an OT loss point).
    await db
      .insertInto("nhl.game")
      .values([game(2023020001, EDM, TOR, 4, 1), game(2023020002, TOR, EDM, 3, 2, "OT")])
      .execute();
    await db
      .insertInto("nhl.skater_game_stats")
      .values([
        {
          game_id: 2023020001,
          player_id: MCDAVID,
          team_id: EDM,
          goals: 2,
          assists: 1,
          points: 3,
          toi_seconds: 1300,
        },
        {
          game_id: 2023020002,
          player_id: MCDAVID,
          team_id: EDM,
          goals: 0,
          assists: 2,
          points: 2,
          toi_seconds: 1400,
        },
        {
          game_id: 2023020001,
          player_id: MARNER,
          team_id: TOR,
          goals: 1,
          assists: 0,
          points: 1,
          toi_seconds: 1200,
        },
      ])
      .execute();
    await db
      .insertInto("nhl.goalie_game_stats")
      .values([
        {
          game_id: 2023020001,
          player_id: SKINNER,
          team_id: EDM,
          starter: true,
          decision: "W",
          shots_against: 30,
          saves: 29,
          goals_against: 1,
          toi_seconds: 3600,
        },
        {
          game_id: 2023020002,
          player_id: SKINNER,
          team_id: EDM,
          starter: true,
          decision: "O",
          shots_against: 20,
          saves: 17,
          goals_against: 3,
          toi_seconds: 3700,
        },
      ])
      .execute();
    await db
      .insertInto("nst.skater_season_onice")
      .values([
        {
          season_id: SEASON,
          game_type: 2,
          situation: "5v5",
          player_id: MCDAVID,
          player_name: "Connor McDavid",
          teams: "EDM",
          cf_pct: 58.1,
        },
        {
          season_id: SEASON,
          game_type: 2,
          situation: "pp",
          player_id: MCDAVID,
          player_name: "Connor McDavid",
          teams: "EDM",
          cf_pct: 90,
        },
      ])
      .execute();
    await db
      .insertInto("nst.skater_season_individual")
      .values({
        season_id: SEASON,
        game_type: 2,
        situation: "5v5",
        player_id: MCDAVID,
        player_name: "Connor McDavid",
        teams: "EDM",
        ixg: 21.5,
      })
      .execute();
    for (const v of ["skater_season", "goalie_season", "team_season"]) {
      await sql`refresh materialized view ${sql.raw(`mart.${v}`)}`.execute(db);
    }
  }, 120_000);

  afterAll(async () => {
    await db.destroy();
    await drop();
  });

  test("routes need the admin key", async () => {
    const res = await createApp(db, { adminKey: KEY }).request("/seasons");
    expect(res.status).toBe(401);
  });

  test("season list counts teams and games", async () => {
    const { body } = await get<SeasonSummary[]>("/seasons");
    expect(body).toEqual([
      { seasonId: SEASON, label: "2023-24", teams: 2, gamesLoaded: 2, gamesPerTeam: 82 },
    ]);
  });

  test("season standings award the OT loss point and rank leaders", async () => {
    const { body } = await get<SeasonDetail>(`/seasons/${String(SEASON)}`);
    expect(body.standings.map((s) => [s.abbrev, s.wins, s.losses, s.otLosses, s.points])).toEqual([
      ["EDM", 1, 0, 1, 3],
      ["TOR", 1, 1, 0, 2],
    ]);
    expect(body.pointsLeaders[0]).toMatchObject({
      name: "Connor McDavid",
      points: 5,
      teams: "EDM",
    });
    expect(body.goalieLeaders[0]).toMatchObject({ name: "Stuart Skinner", gp: 2, svPct: 0.92 });
  });

  test("playoffs are empty when none are loaded", async () => {
    const { body } = await get<SeasonDetail>(`/seasons/${String(SEASON)}?type=playoffs`);
    expect(body.gameType).toBe(3);
    expect(body.standings).toEqual([]);
  });

  test("team list, history and roster", async () => {
    const teams = await get<TeamSummary[]>("/teams");
    expect(teams.body.map((t) => t.abbrev)).toEqual(["EDM", "TOR"]);

    const team = await get<TeamDetail>(`/teams/${String(EDM)}`);
    expect(team.body.seasons).toHaveLength(1);
    expect(team.body.seasons[0]).toMatchObject({ label: "2023-24", points: 3, goalsFor: 6 });

    const roster = await get<TeamRoster>(`/teams/${String(EDM)}/seasons/${String(SEASON)}`);
    expect(roster.body.skaters).toEqual([
      expect.objectContaining({ name: "Connor McDavid", gp: 2, points: 5, toiPerGame: 1350 }),
    ]);
    expect(roster.body.goalies[0]).toMatchObject({ wins: 1, otLosses: 1, gaa: 1.97 });
  });

  test("unknown team is a 404", async () => {
    expect((await get(`/teams/999`)).status).toBe(404);
  });

  test("player search matches part of a name", async () => {
    const { body } = await get<PlayerHit[]>("/players?q=mcdav");
    expect(body).toEqual([
      {
        playerId: MCDAVID,
        name: "Connor McDavid",
        position: "C",
        lastSeason: SEASON,
        teams: "EDM",
      },
    ]);
    expect((await get("/players?q=m")).status).toBe(400);
    expect((await get<PlayerHit[]>("/players?q=%25_x")).body).toEqual([]);
  });

  test("skater page has season totals and NST 5v5 and all only", async () => {
    const { body } = await get<PlayerDetail>(`/players/${String(MCDAVID)}`);
    expect(body.kind).toBe("skater");
    expect(body.seasons[0]).toMatchObject({
      goals: 2,
      assists: 3,
      points: 5,
      teams: "EDM",
      toi: 2700,
    });
    expect(body.nst).toEqual([
      expect.objectContaining({ situation: "5v5", cfPct: 58.1, ixg: 21.5 }),
    ]);
  });

  test("goalie page uses goalie stats", async () => {
    const { body } = await get<PlayerDetail>(`/players/${String(SKINNER)}`);
    expect(body.kind).toBe("goalie");
    expect(body.seasons[0]).toMatchObject({
      gp: 2,
      wins: 1,
      svPct: 0.92,
      saves: 46,
      shotsAgainst: 50,
      toi: 7300,
    });
  });
});
