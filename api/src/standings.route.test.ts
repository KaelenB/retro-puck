import type { DB } from "@kaelenb/retropuck-db";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import type { StandingsResponse } from "./routes/views.ts";
import { createTestDatabase } from "./test-db.ts";

const baseUrl = process.env.DATABASE_URL;
const KEY = "test-admin-key";
const AUTH = { Authorization: `Bearer ${KEY}` };
const OLD = 20232024;
const SEASON = 20242025;
const DIVISIONS = ["Atlantic", "Metropolitan", "Central", "Pacific"];

describe.skipIf(baseUrl === undefined)("standings", () => {
  let db: Kysely<DB>;
  let drop: () => Promise<void> = () => Promise.resolve();
  const get = async (path: string) => {
    const res = await createApp(db, { adminKey: KEY }).request(path, { headers: AUTH });
    return { status: res.status, body: (await res.json()) as StandingsResponse };
  };
  const refresh = () => sql`refresh materialized view mart.team_season`.execute(db);

  beforeAll(async () => {
    const t = await createTestDatabase(baseUrl ?? "");
    drop = t.drop;
    db = createDb(t.url);
  });

  afterAll(async () => {
    await db.destroy();
    await drop();
  });

  test("no games yet: an empty season list, not an error", async () => {
    const { status, body } = await get("/standings");
    expect(status).toBe(200);
    expect(body.seasonId).toBeNull();
    expect(body.seasons).toEqual([]);
    expect(body.teams).toEqual([]);
  });

  test("the newest season with games is the default, with the wild-card picture", async () => {
    await db
      .insertInto("nhl.season")
      .values([
        { season_id: OLD, regular_season_games: 82 },
        { season_id: SEASON, regular_season_games: 82 },
      ])
      .execute();
    // 20 clubs, five per division; team n is in DIVISIONS[n % 4].
    const ids = Array.from({ length: 20 }, (_, i) => i + 1);
    await db
      .insertInto("nhl.team")
      .values(ids.map((id) => ({ team_id: id, full_name: `Club ${String(id)}` })))
      .execute();
    await db
      .insertInto("nhl.team_season")
      .values(
        [OLD, SEASON].flatMap((season_id) =>
          ids.map((id) => {
            const division = DIVISIONS[id % 4] ?? "";
            const east = division === "Atlantic" || division === "Metropolitan";
            return {
              team_id: id,
              season_id,
              abbrev: `C${String(id)}`,
              conference: season_id === SEASON ? (east ? "Eastern" : "Western") : null,
              division: season_id === SEASON ? division : null,
            };
          }),
        ),
      )
      .execute();
    let n = 0;
    const game = (
      season: number,
      home: number,
      away: number,
      hs: number,
      as: number,
      last = "REG",
    ) => {
      n += 1;
      return {
        game_id: Math.floor(season / 10000) * 1_000_000 + 20_000 + n,
        season_id: season,
        game_type: 2,
        game_date: new Date(Date.UTC(Math.floor(season / 10000), 10, 1) + n * 86_400_000),
        game_state: "OFF",
        home_team_id: home,
        away_team_id: away,
        home_score: hs,
        away_score: as,
        last_period_type: last,
      };
    };
    await db
      .insertInto("nhl.game")
      .values([
        game(OLD, 1, 2, 3, 2),
        game(SEASON, 1, 2, 3, 2, "SO"),
        game(SEASON, 3, 4, 1, 0),
        game(SEASON, 2, 1, 4, 1),
        // A future game never counts.
        { ...game(SEASON, 5, 6, 0, 0), game_state: "FUT", home_score: null, away_score: null },
      ])
      .execute();
    await refresh();

    const { status, body } = await get("/standings");
    expect(status).toBe(200);
    expect(body.seasonId).toBe(SEASON);
    expect(body.seasons.map((s) => s.seasonId)).toEqual([SEASON, OLD]);
    expect(body.teams).toHaveLength(20);
    expect(body.through).toBe("2024-11-05");
    const two = body.teams.find((t) => t.teamId === 2);
    expect(two).toMatchObject({
      gp: 2,
      wins: 1,
      otLosses: 1,
      points: 3,
      rw: 1,
      row: 1,
      remaining: 80,
    });
    expect(body.teams[0]?.teamId).toBe(2); // 3 points in 2 games
    expect(body.wildCard?.map((c) => c.name)).toEqual(["Eastern", "Western"]);
    expect(body.playoffs?.[0]?.series).toHaveLength(4);
    expect(body.playoffsHypothetical).toBe(false);
    expect(body.complete).toBe(false);
  });

  test("a season without alignment still ranks the league, with no playoff picture", async () => {
    const { body } = await get(`/standings?season=${String(OLD)}`);
    expect(body.seasonId).toBe(OLD);
    expect(body.league.map((r) => r.teamId)).toEqual([1, 2]);
    expect(body.wildCard).toBeNull();
    expect(body.conferences).toEqual([]);
  });

  test("validates the season", async () => {
    const res = await createApp(db, { adminKey: KEY }).request("/standings?season=abc", {
      headers: AUTH,
    });
    expect(res.status).toBe(400);
    expect((await get("/standings?season=20002001")).status).toBe(404);
  });
});
