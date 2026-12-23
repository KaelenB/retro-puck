import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import { numberAt, ranker, type AnalyticsRecord } from "../percentiles.ts";
import {
  metricsOf,
  type AnalyticsRow,
  type AnalyticsScope,
  type AnalyticsTable,
  type PeerGroup,
} from "./analytics-views.ts";
import { gameTypeQuery, seasonIdParam, seasonLabel } from "./params.ts";

const params = z.object({
  scope: z.enum(["skaters", "goalies", "teams"]),
  season: seasonIdParam.shape.season,
});
const query = gameTypeQuery.extend({
  /** Only this team's players; they are still ranked against the whole league. */
  team: z.coerce.number().int().positive().optional(),
  /** Comma-separated metric keys; every metric when left out. */
  metrics: z.string().max(400).optional(),
});

interface Named {
  row: AnalyticsRecord;
  id: number;
  name: string;
  teams: string | null;
  group: PeerGroup | null;
}

const playerName = sql<string>`p.first_name || ' ' || p.last_name`;

/** GET /analytics/:scope/:season: one season's players or teams with league standings. */
export function analyticsRoutes(db: Kysely<DB>) {
  async function skaters(season: number, type: number): Promise<Named[]> {
    const rows = await db
      .selectFrom("mart.skater_analytics as a")
      .innerJoin("nhl.player as p", "p.player_id", "a.player_id")
      .selectAll("a")
      .select(playerName.as("name"))
      .where("a.season_id", "=", season)
      .where("a.game_type", "=", type)
      .execute();
    return rows.map((r) => ({
      row: r,
      id: r.player_id ?? 0,
      name: r.name,
      teams: r.teams,
      group: r.pos_group === "D" ? "D" : "F",
    }));
  }

  async function goalies(season: number, type: number): Promise<Named[]> {
    const rows = await db
      .selectFrom("mart.goalie_analytics as a")
      .innerJoin("nhl.player as p", "p.player_id", "a.player_id")
      .selectAll("a")
      .select(playerName.as("name"))
      .where("a.season_id", "=", season)
      .where("a.game_type", "=", type)
      .execute();
    return rows.map((r) => ({
      row: r,
      id: r.player_id ?? 0,
      name: r.name,
      teams: r.teams,
      group: "G",
    }));
  }

  async function teams(season: number, type: number): Promise<Named[]> {
    const rows = await db
      .selectFrom("mart.team_analytics as a")
      .innerJoin("nhl.team as t", "t.team_id", "a.team_id")
      .leftJoin("nhl.team_season as ts", (j) =>
        j.onRef("ts.team_id", "=", "a.team_id").onRef("ts.season_id", "=", "a.season_id"),
      )
      .selectAll("a")
      .select(["t.full_name", "ts.abbrev"])
      .where("a.season_id", "=", season)
      .where("a.game_type", "=", type)
      .execute();
    return rows.map((r) => ({
      row: r,
      id: r.team_id ?? 0,
      name: r.full_name,
      teams: r.abbrev,
      group: null,
    }));
  }

  function load(scope: AnalyticsScope, season: number, type: number): Promise<Named[]> {
    switch (scope) {
      case "skaters":
        return skaters(season, type);
      case "goalies":
        return goalies(season, type);
      case "teams":
        return teams(season, type);
      default: {
        const never: never = scope;
        throw new Error(`unknown scope ${String(never)}`);
      }
    }
  }

  /** Players who dressed for a team that season. */
  async function playersOf(team: number, scope: AnalyticsScope, season: number, type: number) {
    const rows = await db
      .selectFrom(scope === "goalies" ? "mart.goalie_season" : "mart.skater_season")
      .select("player_id")
      .where("team_id", "=", team)
      .where("season_id", "=", season)
      .where("game_type", "=", type)
      .execute();
    return new Set(rows.map((r) => r.player_id));
  }

  return new Hono().get(
    "/:scope/:season",
    zValidator("param", params),
    zValidator("query", query),
    async (c) => {
      const { scope, season } = c.req.valid("param");
      const { type, team, metrics: keys } = c.req.valid("query");
      const catalog = metricsOf(scope);
      const asked = keys?.split(",").filter((k) => k !== "");
      const unknown = asked?.find((k) => !catalog.some((x) => x.key === k));
      if (unknown !== undefined)
        return c.json({ error: `unknown ${scope} metric ${unknown}` }, 400);
      const metrics = asked === undefined ? catalog : catalog.filter((x) => asked.includes(x.key));

      const all = await load(scope, season, type);
      const on =
        team === undefined || scope === "teams" ? null : await playersOf(team, scope, season, type);
      const groups = Map.groupBy(all, (x) => x.group);
      const rows = [...groups.values()].flatMap((peers) => {
        const place = ranker(
          peers.map((x) => x.row),
          metrics,
          type,
        );
        return peers
          .filter((x) => on === null || on.has(x.id))
          .map((x): AnalyticsRow => ({
            id: x.id,
            name: x.name,
            teams: x.teams,
            group: x.group,
            gp: numberAt(x.row, "gp") ?? 0,
            metrics: place(x.row),
          }));
      });
      const body: AnalyticsTable = {
        scope,
        seasonId: season,
        label: seasonLabel(season),
        gameType: type,
        rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
      };
      c.header("Cache-Control", "private, max-age=60, stale-while-revalidate=600");
      return c.json(body);
    },
  );
}
