import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import {
  OTHER_FORMAT,
  OT_LOSS_POINT_FROM,
  WILD_CARD_FROM,
  clinches,
  picture,
  tally,
  type GameRow,
} from "../standings.ts";
import { seasonLabel } from "./params.ts";
import type { StandingsResponse } from "./views.ts";

const standingsQuery = z.object({
  season: z.coerce.number().int().min(19000000).max(30000000).optional(),
});

const EMPTY: Omit<StandingsResponse, "seasons"> = {
  seasonId: null,
  label: null,
  gamesPerTeam: null,
  through: null,
  complete: false,
  otLossPoint: true,
  teams: [],
  league: [],
  conferences: [],
  divisions: [],
  wildCard: null,
  playoffs: null,
  playoffsHypothetical: false,
};

export function standingsRoutes(db: Kysely<DB>) {
  return new Hono().get("/", zValidator("query", standingsQuery), async (c) => {
    const seasons = (
      await db
        .selectFrom("mart.team_season")
        .select("season_id")
        .distinct()
        .where("game_type", "=", 2)
        .orderBy("season_id", "desc")
        .execute()
    )
      .map((r) => r.season_id)
      .filter((s): s is number => s !== null)
      .map((seasonId) => ({ seasonId, label: seasonLabel(seasonId) }));
    // Default: the newest season with a final game, so the season in progress shows first.
    const seasonId = c.req.valid("query").season ?? seasons[0]?.seasonId;
    if (seasonId === undefined) return c.json({ ...EMPTY, seasons } satisfies StandingsResponse);

    const games: GameRow[] = (
      await db
        .selectFrom("nhl.game")
        .select([
          "game_id",
          sql<string>`to_char(game_date, 'YYYY-MM-DD')`.as("date"),
          "home_team_id",
          "away_team_id",
          "home_score",
          "away_score",
          "last_period_type",
        ])
        .where("season_id", "=", seasonId)
        .where("game_type", "=", 2)
        .where("game_state", "in", ["OFF", "FINAL"])
        .where("home_score", "is not", null)
        .where("away_score", "is not", null)
        .orderBy("game_date")
        .orderBy("start_time_utc")
        .orderBy("game_id")
        .execute()
    ).map((g) => ({
      gameId: g.game_id,
      date: g.date,
      homeId: g.home_team_id,
      awayId: g.away_team_id,
      homeScore: g.home_score ?? 0,
      awayScore: g.away_score ?? 0,
      lastPeriod: g.last_period_type,
    }));

    const played = new Set(games.flatMap((g) => [g.homeId, g.awayId]));
    const teams = (
      await db
        .selectFrom("nhl.team_season as ts")
        .innerJoin("nhl.team as t", "t.team_id", "ts.team_id")
        .select(["ts.team_id", "t.full_name", "ts.abbrev", "ts.conference", "ts.division"])
        .where("ts.season_id", "=", seasonId)
        .execute()
    )
      // Aligned clubs show before their first game; playoff-only rows never come up here.
      .filter((t) => played.has(t.team_id) || t.conference !== null || t.division !== null)
      .map((t) => ({
        teamId: t.team_id,
        name: t.full_name,
        abbrev: t.abbrev,
        conference: t.conference,
        division: t.division,
      }));
    const season = await db
      .selectFrom("nhl.season")
      .select("regular_season_games")
      .where("season_id", "=", seasonId)
      .executeTakeFirst();
    if (season === undefined && teams.length === 0)
      return c.json({ error: "season not found" }, 404);
    const gamesPerTeam = season?.regular_season_games ?? null;

    const rows = tally(seasonId, teams, games, gamesPerTeam);
    const p = picture(seasonId, rows, games);
    const marks = clinches(rows, p);
    const byId = new Map(
      rows.map((t) => [t.teamId, { ...t, clinch: marks.get(t.teamId) ?? null }]),
    );
    const body: StandingsResponse = {
      seasonId,
      label: seasonLabel(seasonId),
      seasons,
      gamesPerTeam,
      through: games.at(-1)?.date ?? null,
      complete: rows.length > 0 && rows.every((t) => t.remaining === 0),
      otLossPoint: seasonId >= OT_LOSS_POINT_FROM,
      teams: p.league.map((r) => byId.get(r.teamId)).filter((t) => t !== undefined),
      league: p.league,
      conferences: p.conferences,
      divisions: p.divisions,
      wildCard: p.wildCard,
      playoffs: p.playoffs,
      playoffsHypothetical: seasonId < WILD_CARD_FROM || OTHER_FORMAT.has(seasonId),
    };
    c.header("Cache-Control", "private, max-age=60, stale-while-revalidate=600");
    return c.json(body);
  });
}
