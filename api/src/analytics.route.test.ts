import type { DB } from "@kaelenb/retropuck-db";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import {
  metricsOf,
  type AnalyticsTable,
  type PlayerPercentiles,
} from "./routes/analytics-views.ts";
import type { PlayerDetail } from "./routes/views.ts";
import { createTestDatabase } from "./test-db.ts";

const baseUrl = process.env.DATABASE_URL;
const KEY = "test-admin-key";
const SEASON = 20232024;
const HAR = 1;
const BAY = 2;
const FORWARDS = 20;
const STAR = 100 + FORWARDS; // the best forward: most goals per 60, HAR
const DMAN = 200;

describe.skipIf(baseUrl === undefined)("analytics", () => {
  let db: Kysely<DB>;
  let drop: () => Promise<void> = () => Promise.resolve();
  const get = async (path: string) => {
    const res = await createApp(db, { adminKey: KEY }).request(path, {
      headers: { Authorization: `Bearer ${KEY}` },
    });
    return { status: res.status, body: await res.json() };
  };

  beforeAll(async () => {
    const t = await createTestDatabase(baseUrl ?? "");
    drop = t.drop;
    db = createDb(t.url);
    await db.insertInto("nhl.season").values({ season_id: SEASON }).execute();
    await db
      .insertInto("nhl.team")
      .values([
        { team_id: HAR, full_name: "Harbor City Comets" },
        { team_id: BAY, full_name: "Bayport Lumberjacks" },
      ])
      .execute();
    await db
      .insertInto("nhl.team_season")
      .values([
        { team_id: HAR, season_id: SEASON, abbrev: "HAR" },
        { team_id: BAY, season_id: SEASON, abbrev: "BAY" },
      ])
      .execute();
    const forwards = Array.from({ length: FORWARDS }, (_, i) => 101 + i);
    const ids = [...forwards, DMAN];
    await db
      .insertInto("nhl.player")
      .values(
        ids.map((id) => ({
          player_id: id,
          first_name: "Player",
          last_name: String(id),
          position: id === DMAN ? "D" : "C",
        })),
      )
      .execute();
    // 100 games so the season's scoring level counts; one goal each by the star.
    const games = Array.from({ length: 100 }, (_, i) => i + 1);
    await db
      .insertInto("nhl.game")
      .values(
        games.map((game_id) => ({
          game_id,
          season_id: SEASON,
          game_type: 2,
          game_date: new Date("2023-11-01"),
          game_state: "OFF",
          home_team_id: HAR,
          away_team_id: BAY,
          home_score: 2,
          away_score: 1,
          last_period_type: "REG",
        })),
      )
      .execute();
    await db
      .insertInto("nhl.skater_game_stats")
      .values(
        games.flatMap((game_id) => [
          { game_id, player_id: STAR, team_id: HAR, goals: 2, assists: 0, points: 2 },
          { game_id, player_id: 101, team_id: BAY, goals: 1, assists: 0, points: 1 },
        ]),
      )
      .execute();
    const key = { season_id: SEASON, game_type: 2, teams: "HAR" };
    await db
      .insertInto("nst.skater_season_individual")
      .values(
        ids.flatMap((id) =>
          ["all", "5v5"].map((situation) => ({
            ...key,
            situation,
            player_id: id,
            player_name: `Player ${String(id)}`,
            position: id === DMAN ? "D" : "C",
            gp: 82,
            toi: 1200,
            goals: id - 100,
          })),
        ),
      )
      .execute();
    await db
      .insertInto("nst.team_season")
      .values(
        [HAR, BAY].map((team_id) => ({
          season_id: SEASON,
          game_type: 2,
          situation: "5v5",
          team_id,
          team_name: String(team_id),
          gp: 82,
          toi: 4000,
          xgf: 100 + team_id,
          xga: 100,
        })),
      )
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

  test("player percentiles compare forwards with forwards only", async () => {
    const { body } = await get(`/players/${String(STAR)}/percentiles`);
    const b = body as PlayerPercentiles;
    expect(b).toMatchObject({ scope: "skaters", group: "F", gameType: 2 });
    expect(b.seasons).toHaveLength(1);
    expect(b.seasons[0]).toMatchObject({
      seasonId: SEASON,
      label: "2023-24",
      gp: 82,
      teams: "HAR",
    });
    // The defenseman scored more, but is not a peer.
    expect(b.seasons[0]?.metrics.goals_60).toEqual({ value: 1, pct: 98, rank: 1, of: FORWARDS });
    expect(b.seasons[0]?.metrics.xgf_pct).toBeUndefined();
  });

  test("a lone defenseman has values but no standing", async () => {
    const b = (await get(`/players/${String(DMAN)}/percentiles`)).body as PlayerPercentiles;
    expect(b.group).toBe("D");
    expect(b.seasons[0]?.metrics.goals_60).toMatchObject({ value: 5, pct: null });
  });

  test("no seasons in the playoffs, 404 for nobody", async () => {
    const b = (await get(`/players/${String(STAR)}/percentiles?type=playoffs`))
      .body as PlayerPercentiles;
    expect(b.seasons).toEqual([]);
    expect((await get("/players/999999/percentiles")).status).toBe(404);
  });

  test("a team filter keeps league-wide standings", async () => {
    const path = `/analytics/skaters/${String(SEASON)}`;
    const all = (await get(path)).body as AnalyticsTable;
    expect(all.rows).toHaveLength(FORWARDS + 1);
    const bay = (await get(`${path}?team=${String(BAY)}&metrics=goals_60`)).body as AnalyticsTable;
    expect(bay.rows.map((r) => r.id)).toEqual([101]);
    expect(bay.rows[0]?.metrics).toEqual({
      goals_60: { value: 0.05, pct: 3, rank: FORWARDS, of: FORWARDS },
    });
  });

  test("teams and bad requests", async () => {
    const t = (await get(`/analytics/teams/${String(SEASON)}`)).body as AnalyticsTable;
    expect(t.rows.map((r) => [r.teams, r.group])).toEqual([
      ["BAY", null],
      ["HAR", null],
    ]);
    expect((await get(`/analytics/teams/${String(SEASON)}?metrics=nope`)).status).toBe(400);
    expect((await get("/analytics/coaches/20232024")).status).toBe(400);
    expect((await get("/analytics/teams/5")).status).toBe(400);
  });

  test("points are adjusted to a six-goal league", async () => {
    const b = (await get(`/players/${String(STAR)}`)).body as PlayerDetail;
    if (b.kind !== "skater") throw new Error("skater expected");
    // 3 goals a game league-wide, so 200 points are worth 400.
    expect(b.seasons[0]).toMatchObject({ points: 200, adjPoints: 400 });
  });

  test("every catalog metric is a column of its view", async () => {
    for (const [scope, view] of [
      ["skaters", "skater_analytics"],
      ["goalies", "goalie_analytics"],
      ["teams", "team_analytics"],
    ] as const) {
      const { rows } = await sql<{ name: string }>`
        select attname as name from pg_attribute
        where attrelid = ${`mart.${view}`}::regclass and attnum > 0`.execute(db);
      const cols = new Set(rows.map((r) => r.name));
      for (const x of metricsOf(scope)) {
        expect(cols, `${scope} ${x.key}`).toContain(x.key);
        if (x.min !== undefined) expect(cols).toContain(x.min);
      }
    }
  });
});
