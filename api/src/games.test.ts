import type { DB } from "@kaelenb/retropuck-db";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import type { GameCalendar, GameDetail, GameShifts, TeamLineup } from "./routes/game-views.ts";
import { groupOf, periodLabel, resultFor, shiftPeriods, strengthOf } from "./routes/games.ts";
import { createTestDatabase } from "./test-db.ts";

const baseUrl = process.env.DATABASE_URL;
const KEY = "test-admin-key";
const AUTH = { Authorization: `Bearer ${KEY}` };
const OLD = 20232024;
const SEASON = 20242025;
// Fictional teams and players.
const HAR = 1;
const BAY = 2;
const PIN = 3;
const SKATER = 9000001; // HAR, then traded to PIN
const GOALIE = 9000002; // BAY
const OTHER = 9000003; // PIN

const G1 = 2024020001; // HAR 3 - BAY 2 OT, home HAR
const G2 = 2024020002; // BAY 1 - HAR 4, home BAY
const G3 = 2024020003; // PIN 2 - HAR 1 (skater now on PIN), home PIN
const G4 = 2024020004; // future: HAR at PIN
const G0 = 2023020001; // last season

describe("game helpers", () => {
  test("period labels", () => {
    expect(periodLabel(1, "REG", 2)).toBe("1st");
    expect(periodLabel(4, "OT", 2)).toBe("OT");
    expect(periodLabel(5, "SO", 2)).toBe("SO");
    expect(periodLabel(6, "OT", 3)).toBe("3OT");
  });

  test("results give the OT loss only in the regular season from 1999-2000", () => {
    const g = {
      home_team_id: HAR,
      home_score: 3,
      away_score: 2,
      last_period_type: "OT",
      game_type: 2,
      season_id: SEASON,
    };
    expect(resultFor(HAR, g)).toBe("W");
    expect(resultFor(BAY, g)).toBe("OTL");
    expect(resultFor(BAY, { ...g, game_type: 3 })).toBe("L");
    expect(resultFor(BAY, { ...g, season_id: 19981999 })).toBe("L");
    expect(resultFor(BAY, { ...g, away_score: 3 })).toBe("T");
    expect(resultFor(BAY, { ...g, home_score: null, away_score: null })).toBeNull();
  });

  test("shift chart periods and row groups", () => {
    expect(
      shiftPeriods(
        [
          { period: 1, end_s: 1190 },
          { period: 4, end_s: 151 },
        ],
        2,
      ),
    ).toEqual([
      { period: 1, label: "1st", length: 1200 },
      { period: 4, label: "OT", length: 151 },
    ]);
    expect(shiftPeriods([{ period: 5, end_s: 1200 }], 3)).toEqual([
      { period: 5, label: "2OT", length: 1200 },
    ]);
    expect([groupOf("C"), groupOf("L"), groupOf("D"), groupOf("G"), groupOf(null)]).toEqual([
      "F",
      "F",
      "D",
      "G",
      "F",
    ]);
  });

  test("goal strength from the situation code", () => {
    expect(strengthOf("1551", true)).toBe("EV");
    expect(strengthOf("1451", true)).toBe("PP");
    expect(strengthOf("1451", false)).toBe("SH");
    expect(strengthOf("0651", true)).toBe("EN");
    expect(strengthOf(null, true)).toBeNull();
  });
});

describe.skipIf(baseUrl === undefined)("games", () => {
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
      .values([{ season_id: OLD }, { season_id: SEASON }])
      .execute();
    await db
      .insertInto("nhl.team")
      .values([
        { team_id: HAR, full_name: "Harbour Gulls" },
        { team_id: BAY, full_name: "Bayside Otters" },
        { team_id: PIN, full_name: "Pine Ridge Lynx" },
      ])
      .execute();
    await db
      .insertInto("nhl.team_season")
      .values(
        [OLD, SEASON].flatMap((season_id) => [
          { team_id: HAR, season_id, abbrev: "HAR" },
          { team_id: BAY, season_id, abbrev: "BAY" },
          { team_id: PIN, season_id, abbrev: "PIN" },
        ]),
      )
      .execute();
    await db
      .insertInto("nhl.player")
      .values([
        { player_id: SKATER, first_name: "Avery", last_name: "Stone", position: "C" },
        { player_id: GOALIE, first_name: "Robin", last_name: "Vale", position: "G" },
        { player_id: OTHER, first_name: "Casey", last_name: "Moor", position: "D" },
      ])
      .execute();
    const game = (
      game_id: number,
      date: string,
      home: number,
      away: number,
      hs: number | null,
      as: number | null,
      last: string | null = "REG",
    ) => ({
      game_id,
      season_id: Math.floor(game_id / 1_000_000) * 10001 + 1,
      game_type: 2,
      game_date: date,
      start_time_utc: `${date}T23:00:00Z`,
      game_state: hs === null ? "FUT" : "OFF",
      home_team_id: home,
      away_team_id: away,
      home_score: hs,
      away_score: as,
      last_period_type: hs === null ? null : last,
      venue: "Fictional Arena",
    });
    await db
      .insertInto("nhl.game")
      .values([
        game(G0, "2024-03-01", HAR, BAY, 2, 0),
        game(G1, "2024-10-10", HAR, BAY, 3, 2, "OT"),
        game(G2, "2024-10-20", BAY, HAR, 1, 4),
        game(G3, "2024-11-05", PIN, HAR, 2, 1),
        game(G4, "2099-01-10", PIN, HAR, null, null),
      ])
      .execute();
    const line = (game_id: number, player_id: number, team_id: number, goals: number) => ({
      game_id,
      player_id,
      team_id,
      goals,
      assists: 0,
      points: goals,
      plus_minus: 1,
      pim: 2,
      shots: 3,
      hits: 1,
      blocks: 0,
      pp_goals: 0,
      toi_seconds: 1000,
    });
    await db
      .insertInto("nhl.skater_game_stats")
      .values([
        line(G0, SKATER, HAR, 0),
        line(G1, SKATER, HAR, 2),
        line(G2, SKATER, HAR, 1),
        line(G3, SKATER, PIN, 1),
        line(G3, OTHER, PIN, 1),
        line(G1, OTHER, BAY, 1),
      ])
      .execute();
    await db
      .insertInto("nhl.goalie_game_stats")
      .values([
        // Dressed as the backup in G2 and never went in.
        { game_id: G2, player_id: GOALIE, team_id: BAY, starter: false, toi_seconds: 0 },
        {
          game_id: G1,
          player_id: GOALIE,
          team_id: BAY,
          starter: true,
          decision: "O",
          shots_against: 30,
          saves: 27,
          goals_against: 3,
          toi_seconds: 3900,
        },
      ])
      .execute();
    // play_event and shift are partitioned by season (data/retropuck/db/partitions.py).
    for (const table of ["play_event", "shift"])
      await sql`create table ${sql.raw(`nhl.${table}_${String(SEASON)}`)} partition of ${sql.raw(`nhl.${table}`)} for values from (2024000000) to (2025000000)`.execute(
        db,
      );
    const ev = (
      event_id: number,
      period: number,
      type_desc: string,
      team: number,
      extra: Partial<{
        x: number;
        y: number;
        player_1_id: number;
        player_2_id: number;
        situation_code: string;
        details: Record<string, string | number>;
      }> = {},
    ) => ({
      game_id: G1,
      event_id,
      sort_order: event_id,
      period,
      period_type: period > 3 ? "OT" : "REG",
      time_in_period_s: 60 * event_id,
      type_desc,
      event_owner_team_id: team,
      ...extra,
      details: extra.details === undefined ? null : JSON.stringify(extra.details),
    });
    await db
      .insertInto("nhl.play_event")
      .values([
        ev(1, 1, "faceoff", HAR, { player_1_id: SKATER, player_2_id: OTHER }),
        ev(2, 1, "shot-on-goal", HAR, { x: -60, y: 10, player_1_id: SKATER }),
        ev(3, 1, "goal", HAR, {
          x: -80,
          y: 5,
          player_1_id: SKATER,
          situation_code: "1451",
          details: { scoringPlayerTotal: 5, homeScore: 1, awayScore: 0 },
        }),
        ev(4, 2, "penalty", BAY, {
          player_1_id: OTHER,
          player_2_id: SKATER,
          details: { descKey: "high-sticking", duration: 2 },
        }),
        ev(5, 2, "goal", BAY, {
          x: 70,
          y: -3,
          player_1_id: OTHER,
          situation_code: "1551",
          details: { homeScore: 1, awayScore: 1 },
        }),
        ev(6, 4, "goal", HAR, {
          x: 75,
          y: 2,
          player_1_id: SKATER,
          situation_code: "1331",
          details: { homeScore: 3, awayScore: 2 },
        }),
      ])
      .execute();
    await db
      .insertInto("nhl.shift")
      .values([
        {
          game_id: G1,
          shift_id: 1,
          player_id: SKATER,
          team_id: HAR,
          period: 1,
          start_s: 0,
          end_s: 45,
          duration_s: 45,
        },
        {
          game_id: G1,
          shift_id: 2,
          player_id: SKATER,
          team_id: HAR,
          period: 1,
          start_s: 90,
          end_s: 130,
          duration_s: 40,
        },
        {
          game_id: G1,
          shift_id: 3,
          player_id: SKATER,
          team_id: HAR,
          period: 4,
          start_s: 0,
          end_s: 150,
          duration_s: 150,
        },
        {
          game_id: G1,
          shift_id: 4,
          player_id: OTHER,
          team_id: BAY,
          period: 2,
          start_s: 100,
          end_s: 160,
          duration_s: 60,
        },
        {
          game_id: G1,
          shift_id: 5,
          player_id: GOALIE,
          team_id: BAY,
          period: 1,
          start_s: 0,
          end_s: 1200,
          duration_s: 1200,
        },
      ])
      .execute();
  }, 120_000);

  afterAll(async () => {
    await db.destroy();
    await drop();
  });

  test("team calendar defaults to the season under way", async () => {
    const { body } = await get<GameCalendar>(`/games/teams/${String(HAR)}`);
    expect(body.seasons).toEqual([SEASON, OLD]);
    expect(body.seasonId).toBe(SEASON);
    expect(body.games.map((g) => [g.gameId, g.result, g.loaded])).toEqual([
      [G1, "W", true],
      [G2, "W", true],
      [G3, "L", true],
      [G4, null, false],
    ]);
    expect(body.games[0]?.date).toBe("2024-10-10");
    expect(body.games[0]?.away.abbrev).toBe("BAY");
  });

  test("team calendar for an older season, and unknown teams", async () => {
    const { body } = await get<GameCalendar>(`/games/teams/${String(BAY)}?season=${String(OLD)}`);
    expect(body.games.map((g) => [g.gameId, g.result])).toEqual([[G0, "L"]]);
    expect((await get(`/games/teams/999`)).status).toBe(404);
    expect((await get(`/games/teams/${String(HAR)}?season=12`)).status).toBe(400);
  });

  test("overtime loss on the loser's calendar", async () => {
    const { body } = await get<GameCalendar>(`/games/teams/${String(BAY)}`);
    expect(body.games.find((g) => g.gameId === G1)?.result).toBe("OTL");
  });

  test("player calendar follows a trade and carries the player's line", async () => {
    const { body } = await get<GameCalendar>(`/games/players/${String(SKATER)}`);
    expect(body.seasonId).toBe(SEASON);
    expect(body.games.map((g) => [g.gameId, g.teamId, g.result])).toEqual([
      [G1, HAR, "W"],
      [G2, HAR, "W"],
      [G3, PIN, "W"],
      [G4, PIN, null],
    ]);
    expect(body.games[0]?.line).toMatchObject({ kind: "skater", goals: 2 });
    expect(body.games[3]?.line).toBeNull();
  });

  test("goalie calendar lines", async () => {
    const { body } = await get<GameCalendar>(`/games/players/${String(GOALIE)}`);
    expect(body.games.map((g) => g.gameId)).toEqual([G1, G2]);
    expect(body.games[0]?.line).toMatchObject({ kind: "goalie", saves: 27, decision: "O" });
    expect(body.games[1]?.line).toBeNull();
  });

  test("game review from box score and play-by-play", async () => {
    const { status, body } = await get<GameDetail>(`/games/${String(G1)}`);
    expect(status).toBe(200);
    expect(body.home.score).toBe(3);
    expect(body.loaded).toEqual({ boxscore: true, plays: true, shifts: true });
    expect(body.periods.map((p) => [p.period, p.home.goals, p.away.goals, p.home.shots])).toEqual([
      ["1st", 1, 0, 2],
      ["2nd", 0, 1, 0],
      ["OT", 1, 0, 1],
    ]);
    expect(body.goals.map((g) => [g.period, g.strength, g.scorer?.name, g.scorer?.total])).toEqual([
      ["1st", "PP", "Avery Stone", 5],
      ["2nd", "EV", "Casey Moor", null],
      ["OT", "EV", "Avery Stone", null],
    ]);
    expect(body.penalties[0]).toMatchObject({
      infraction: "high sticking",
      minutes: 2,
      player: { name: "Casey Moor" },
      drawnBy: { name: "Avery Stone" },
    });
    // Home shoots right, away left.
    expect(body.shots.filter((s) => s.teamId === HAR).every((s) => s.x > 0)).toBe(true);
    expect(body.shots.filter((s) => s.teamId === BAY).every((s) => s.x < 0)).toBe(true);
    expect(body.teamStats.find((s) => s.label === "Faceoffs won")).toMatchObject({
      home: 1,
      away: 0,
    });
    expect(body.skaters.home[0]).toMatchObject({ name: "Avery Stone", shifts: 3 });
    expect(body.goalies.away[0]).toMatchObject({ svPct: 0.9 });
  });

  test("game shifts for the shift chart", async () => {
    const { status, body } = await get<GameShifts>(`/games/${String(G1)}/shifts`);
    expect(status).toBe(200);
    expect(body.periods.map((p) => [p.label, p.length])).toEqual([
      ["1st", 1200],
      ["2nd", 1200],
      ["OT", 360],
    ]);
    expect(body.players.home).toEqual([
      {
        playerId: SKATER,
        name: "Avery Stone",
        position: "C",
        group: "F",
        toi: 235,
        shifts: [
          { period: 1, start: 0, end: 45 },
          { period: 1, start: 90, end: 130 },
          { period: 4, start: 0, end: 150 },
        ],
      },
    ]);
    // Defense before goalies.
    expect(body.players.away.map((p) => [p.name, p.group])).toEqual([
      ["Casey Moor", "D"],
      ["Robin Vale", "G"],
    ]);
    expect(body.events.map((e) => [e.kind, e.period, e.label])).toEqual([
      ["goal", 1, "Goal, Avery Stone (PP)"],
      ["penalty", 2, "Penalty, Casey Moor, 2 min high sticking"],
      ["goal", 2, "Goal, Casey Moor"],
      ["goal", 4, "Goal, Avery Stone"],
    ]);
    expect((await get(`/games/1/shifts`)).status).toBe(404);
  });

  test("team lineup by game", async () => {
    const { body } = await get<TeamLineup>(
      `/games/teams/${String(HAR)}/lineup?season=${String(SEASON)}`,
    );
    // G3 has no HAR box score lines, and G4 isn't played.
    expect(body.games.map((g) => [g.gameId, g.opponent, g.home, g.result])).toEqual([
      [G1, "BAY", true, "W"],
      [G2, "BAY", false, "W"],
    ]);
    expect(body.players).toEqual([
      {
        playerId: SKATER,
        name: "Avery Stone",
        position: "C",
        group: "F",
        games: [{ toi: 1000 }, { toi: 1000 }],
      },
    ]);
    const bay = await get<TeamLineup>(
      `/games/teams/${String(BAY)}/lineup?season=${String(SEASON)}`,
    );
    expect(bay.body.games.map((g) => g.gameId)).toEqual([G1]);
    expect(bay.body.players.map((p) => [p.name, p.group, p.games])).toEqual([
      ["Casey Moor", "D", [{ toi: 1000 }]],
      ["Robin Vale", "G", [{ toi: 3900 }]],
    ]);
    const empty = await get<TeamLineup>(
      `/games/teams/${String(HAR)}/lineup?season=${String(SEASON)}&type=playoffs`,
    );
    expect(empty.body).toMatchObject({ gameType: 3, games: [], players: [] });
    expect((await get(`/games/teams/999/lineup?season=${String(SEASON)}`)).status).toBe(404);
    expect((await get(`/games/teams/${String(HAR)}/lineup`)).status).toBe(400);
  });

  test("a future game has no stats yet", async () => {
    const { body } = await get<GameDetail>(`/games/${String(G4)}`);
    expect(body.state).toBe("FUT");
    expect(body.loaded).toEqual({ boxscore: false, plays: false, shifts: false });
    expect(body.teamStats).toEqual([]);
    expect((await get(`/games/1`)).status).toBe(404);
  });
});
