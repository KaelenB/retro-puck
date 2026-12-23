import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import { numberAt, ranker, type AnalyticsRecord } from "../percentiles.ts";
import { metricsOf, type PlayerPercentiles } from "./analytics-views.ts";
import { gaa, gameTypeQuery, idParam, seasonLabel, svPct } from "./params.ts";
import type { PlayerHit, PlayerBase, PlayerDetail } from "./views.ts";

/** NST situations shown on the player page. */
export const NST_SITUATIONS = ["5v5", "all"] as const;
const SEARCH_LIMIT = 25;
/** Era adjustment: points are scaled to a league where both teams score this many a game. */
const NEUTRAL_GOALS_PER_GAME = 6;
/** Games loaded before a season's scoring level is trusted (regular season, playoffs). */
const MIN_GAMES_FOR_ERA: Record<number, number> = { 2: 100, 3: 20 };

const searchQuery = z.object({ q: z.string().trim().min(2).max(60) });
const n = (v: number | null): number => v ?? 0;
const teamsAgg = sql<string>`string_agg(coalesce(ts.abbrev, '?'), ', ' order by ts.abbrev)`;

export function playerRoutes(db: Kysely<DB>) {
  /** League goals per game (both teams, no shootout goals) by season. */
  async function leagueScoring(seasons: number[], type: number): Promise<Map<number, number>> {
    if (seasons.length === 0) return new Map();
    const [goals, games] = await Promise.all([
      db
        .selectFrom("mart.skater_season")
        .select(["season_id", sql<number>`sum(goals)::int`.as("n")])
        .where("season_id", "in", seasons)
        .where("game_type", "=", type)
        .groupBy("season_id")
        .execute(),
      db
        .selectFrom("mart.team_season")
        .select(["season_id", sql<number>`(sum(gp) / 2)::int`.as("n")])
        .where("season_id", "in", seasons)
        .where("game_type", "=", type)
        .groupBy("season_id")
        .execute(),
    ]);
    const played = new Map(games.map((g) => [g.season_id, g.n]));
    const out = new Map<number, number>();
    for (const g of goals) {
      const gp = played.get(g.season_id) ?? 0;
      if (gp >= (MIN_GAMES_FOR_ERA[type] ?? 100) && g.n > 0) out.set(n(g.season_id), g.n / gp);
    }
    return out;
  }

  return new Hono()
    .get("/", zValidator("query", searchQuery), async (c) => {
      const { q } = c.req.valid("query");
      const pattern = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      const rows = await db
        .selectFrom("nhl.player as p")
        .leftJoinLateral(
          (eb) =>
            eb
              .selectFrom("mart.skater_season as s")
              .select(["s.season_id"])
              .whereRef("s.player_id", "=", "p.player_id")
              .union(
                eb
                  .selectFrom("mart.goalie_season as g")
                  .select(["g.season_id"])
                  .whereRef("g.player_id", "=", "p.player_id"),
              )
              .orderBy("season_id", "desc")
              .limit(1)
              .as("last"),
          (j) => j.onTrue(),
        )
        .select([
          "p.player_id",
          sql<string>`p.first_name || ' ' || p.last_name`.as("name"),
          "p.position",
          "last.season_id",
          sql<string | null>`(
            select string_agg(ts.abbrev, ', ' order by ts.abbrev)
            from (
              select team_id, season_id from mart.skater_season
              where player_id = p.player_id and season_id = last.season_id
              union
              select team_id, season_id from mart.goalie_season
              where player_id = p.player_id and season_id = last.season_id
            ) x
            join nhl.team_season ts on ts.team_id = x.team_id and ts.season_id = x.season_id
          )`.as("teams"),
        ])
        .where(sql<boolean>`(p.first_name || ' ' || p.last_name) ilike ${pattern}`)
        .orderBy(sql`last.season_id is null`)
        .orderBy("last.season_id", "desc")
        .orderBy("p.last_name")
        .limit(SEARCH_LIMIT)
        .execute();
      const body: PlayerHit[] = rows.map((r) => ({
        playerId: r.player_id,
        name: r.name,
        position: r.position,
        lastSeason: r.season_id ?? null,
        teams: r.teams,
      }));
      return c.json(body);
    })
    .get(
      "/:id/percentiles",
      zValidator("param", idParam),
      zValidator("query", gameTypeQuery),
      async (c) => {
        const { id } = c.req.valid("param");
        const { type } = c.req.valid("query");
        const p = await db
          .selectFrom("nhl.player")
          .select(["position"])
          .where("player_id", "=", id)
          .executeTakeFirst();
        if (p === undefined) return c.json({ error: "player not found" }, 404);
        const goalie = p.position === "G";
        const group = goalie ? "G" : p.position === "D" ? "D" : "F";
        // Every peer in every season this player has a row for.
        const rows: AnalyticsRecord[] = goalie
          ? await db
              .selectFrom("mart.goalie_analytics as a")
              .selectAll("a")
              .where("a.game_type", "=", type)
              .where("a.season_id", "in", (eb) =>
                eb
                  .selectFrom("mart.goalie_analytics as me")
                  .select("me.season_id")
                  .where("me.player_id", "=", id)
                  .where("me.game_type", "=", type),
              )
              .execute()
          : await db
              .selectFrom("mart.skater_analytics as a")
              .selectAll("a")
              .where("a.game_type", "=", type)
              .where("a.pos_group", "=", group)
              .where("a.season_id", "in", (eb) =>
                eb
                  .selectFrom("mart.skater_analytics as me")
                  .select("me.season_id")
                  .where("me.player_id", "=", id)
                  .where("me.game_type", "=", type),
              )
              .execute();
        const scope = goalie ? "goalies" : "skaters";
        const body: PlayerPercentiles = {
          playerId: id,
          scope,
          group,
          gameType: type,
          seasons: [...Map.groupBy(rows, (r) => numberAt(r, "season_id") ?? 0)]
            .sort(([a], [b]) => a - b)
            .flatMap(([seasonId, peers]) => {
              const me = peers.find((r) => r.player_id === id);
              if (me === undefined) return [];
              return {
                seasonId,
                label: seasonLabel(seasonId),
                teams: typeof me.teams === "string" ? me.teams : null,
                gp: numberAt(me, "gp") ?? 0,
                metrics: ranker(peers, metricsOf(scope), type)(me),
              };
            }),
        };
        c.header("Cache-Control", "private, max-age=60, stale-while-revalidate=600");
        return c.json(body);
      },
    )
    .get("/:id", zValidator("param", idParam), zValidator("query", gameTypeQuery), async (c) => {
      const { id } = c.req.valid("param");
      const { type } = c.req.valid("query");
      const p = await db
        .selectFrom("nhl.player")
        .selectAll()
        .where("player_id", "=", id)
        .executeTakeFirst();
      if (p === undefined) return c.json({ error: "player not found" }, 404);
      const base: PlayerBase = {
        playerId: p.player_id,
        name: `${p.first_name} ${p.last_name}`,
        position: p.position,
        shootsCatches: p.shoots_catches,
        birthDate: p.birth_date === null ? null : p.birth_date.toISOString().slice(0, 10),
        heightCm: p.height_cm,
        weightKg: p.weight_kg,
        gameType: type,
      };

      if (p.position === "G") {
        const seasons = await db
          .selectFrom("mart.goalie_season as g")
          .leftJoin("nhl.team_season as ts", (j) =>
            j.onRef("ts.team_id", "=", "g.team_id").onRef("ts.season_id", "=", "g.season_id"),
          )
          .select([
            "g.season_id",
            teamsAgg.as("teams"),
            sql<number>`sum(g.gp)::int`.as("gp"),
            sql<number>`sum(g.wins)::int`.as("wins"),
            sql<number>`sum(g.losses)::int`.as("losses"),
            sql<number>`sum(g.ot_losses)::int`.as("ot_losses"),
            sql<number>`sum(g.shutouts)::int`.as("shutouts"),
            sql<number>`sum(g.saves)::int`.as("saves"),
            sql<number>`sum(g.shots_against)::int`.as("shots"),
            sql<number>`sum(g.goals_against)::int`.as("ga"),
            sql<number | null>`sum(g.toi_seconds)::int`.as("toi"),
          ])
          .where("g.player_id", "=", id)
          .where("g.game_type", "=", type)
          .groupBy("g.season_id")
          .orderBy("g.season_id")
          .execute();
        const nst = await db
          .selectFrom("nst.goalie_season")
          .select([
            "season_id",
            "situation",
            "teams",
            "gp",
            "toi",
            "sv_pct",
            "gsaa",
            "hdsv_pct",
            "xg_against",
          ])
          .where("player_id", "=", id)
          .where("game_type", "=", type)
          .where("situation", "in", NST_SITUATIONS)
          .orderBy("season_id")
          .orderBy("situation")
          .execute();
        const body: PlayerDetail = {
          ...base,
          kind: "goalie",
          seasons: seasons.map((s) => ({
            seasonId: n(s.season_id),
            label: seasonLabel(n(s.season_id)),
            teams: s.teams,
            gp: s.gp,
            wins: s.wins,
            losses: s.losses,
            otLosses: s.ot_losses,
            shutouts: s.shutouts,
            svPct: svPct(s.saves, s.shots),
            gaa: gaa(s.ga, s.toi),
            saves: s.saves,
            shotsAgainst: s.shots,
            goalsAgainst: s.ga,
            toi: s.toi,
          })),
          nst: nst.map((r) => ({
            seasonId: r.season_id,
            label: seasonLabel(r.season_id),
            situation: r.situation,
            teams: r.teams,
            gp: r.gp,
            toi: r.toi,
            svPct: r.sv_pct,
            gsaa: r.gsaa,
            hdsvPct: r.hdsv_pct,
            xgAgainst: r.xg_against,
          })),
        };
        return c.json(body);
      }

      const seasons = await db
        .selectFrom("mart.skater_season as s")
        .leftJoin("nhl.team_season as ts", (j) =>
          j.onRef("ts.team_id", "=", "s.team_id").onRef("ts.season_id", "=", "s.season_id"),
        )
        .select([
          "s.season_id",
          teamsAgg.as("teams"),
          sql<number>`sum(s.gp)::int`.as("gp"),
          sql<number>`sum(s.goals)::int`.as("goals"),
          sql<number>`sum(s.assists)::int`.as("assists"),
          sql<number>`sum(s.points)::int`.as("points"),
          sql<number>`sum(s.plus_minus)::int`.as("plus_minus"),
          sql<number>`sum(s.pim)::int`.as("pim"),
          sql<number>`sum(s.shots)::int`.as("shots"),
          sql<number>`sum(s.pp_goals)::int`.as("pp_goals"),
          sql<number | null>`sum(s.toi_seconds)::int`.as("toi"),
        ])
        .where("s.player_id", "=", id)
        .where("s.game_type", "=", type)
        .groupBy("s.season_id")
        .orderBy("s.season_id")
        .execute();
      const scoring = await leagueScoring(
        seasons.map((s) => n(s.season_id)),
        type,
      );
      const nst = await db
        .selectFrom("nst.skater_season_onice as o")
        .leftJoin("nst.skater_season_individual as i", (j) =>
          j
            .onRef("i.player_id", "=", "o.player_id")
            .onRef("i.season_id", "=", "o.season_id")
            .onRef("i.game_type", "=", "o.game_type")
            .onRef("i.situation", "=", "o.situation"),
        )
        .select([
          "o.season_id",
          "o.situation",
          "o.teams",
          "o.gp",
          "o.toi",
          "o.cf_pct",
          "o.xgf_pct",
          "o.hdcf_pct",
          "o.gf_pct",
          "o.pdo",
          "o.off_zone_start_pct",
          "i.ixg",
          "i.icf",
        ])
        .where("o.player_id", "=", id)
        .where("o.game_type", "=", type)
        .where("o.situation", "in", NST_SITUATIONS)
        .orderBy("o.season_id")
        .orderBy("o.situation")
        .execute();
      const body: PlayerDetail = {
        ...base,
        kind: "skater",
        seasons: seasons.map((s) => ({
          seasonId: n(s.season_id),
          label: seasonLabel(n(s.season_id)),
          teams: s.teams,
          gp: s.gp,
          goals: s.goals,
          assists: s.assists,
          points: s.points,
          adjPoints: adjusted(s.points, scoring.get(n(s.season_id))),
          plusMinus: s.plus_minus,
          pim: s.pim,
          shots: s.shots,
          ppGoals: s.pp_goals,
          toiPerGame: s.toi !== null && s.gp > 0 ? Math.round(s.toi / s.gp) : null,
          toi: s.toi,
        })),
        nst: nst.map((r) => ({
          seasonId: r.season_id,
          label: seasonLabel(r.season_id),
          situation: r.situation,
          teams: r.teams,
          gp: r.gp,
          toi: r.toi,
          cfPct: r.cf_pct,
          xgfPct: r.xgf_pct,
          hdcfPct: r.hdcf_pct,
          gfPct: r.gf_pct,
          pdo: r.pdo,
          offZoneStartPct: r.off_zone_start_pct,
          ixg: r.ixg,
          icf: r.icf,
        })),
      };
      return c.json(body);
    });
}

/** Points at a neutral scoring level, 1 decimal; null while the season is too incomplete. */
function adjusted(points: number, goalsPerGame: number | undefined): number | null {
  return goalsPerGame === undefined
    ? null
    : Math.round((10 * points * NEUTRAL_GOALS_PER_GAME) / goalsPerGame) / 10;
}
