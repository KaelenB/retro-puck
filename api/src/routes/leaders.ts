import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import { defaultMinGp, rank, ratio, roundTo, withData } from "../leaders.ts";
import {
  LEADER_CATEGORIES,
  type LeaderBoards,
  type LeaderLine,
  type LeaderQuery,
  type LeaderScope,
  type LeaderTable,
} from "./leader-views.ts";
import { gameTypeQuery } from "./params.ts";

const MAX_TOP = 25;
const ALL_ROWS = 5000;

const scopeParam = z.object({ scope: z.enum(["skaters", "goalies", "teams"]) });
const statParam = scopeParam.extend({ stat: z.string().min(1).max(40) });

const filters = gameTypeQuery.extend({
  season: z.coerce.number().int().min(19000000).max(30000000).optional(),
  team: z.coerce.number().int().positive().optional(),
  span: z.enum(["season", "career", "single"]).default("season"),
  pos: z.enum(["F", "D"]).optional(),
  minGp: z.coerce.number().int().min(1).max(5000).optional(),
});
const boardsQuery = filters.extend({
  top: z.coerce.number().int().min(1).max(MAX_TOP).default(5),
});
const tableQuery = filters.extend({
  limit: z
    .union([z.literal("all"), z.coerce.number().int().min(1).max(1000)])
    .default(25)
    .transform((v) => (v === "all" ? ALL_ROWS : v)),
});

type Filters = z.output<typeof filters>;

/** Spans each scope supports, and what they need: one season needs a season id, franchise
 * spans need a team (league-wide career totals are a later addition). */
function problem(scope: LeaderScope, f: Filters): string | null {
  if (f.span === "season" && f.season === undefined) return "span=season needs season";
  if (f.span !== "season" && f.team === undefined) return `span=${f.span} needs team`;
  if (scope === "teams" && f.span === "career") return "teams have no career span";
  if (scope !== "skaters" && f.pos !== undefined) return "pos is for skaters";
  return null;
}

const n = (v: number | null | undefined): number => v ?? 0;
const name = sql<string>`p.first_name || ' ' || p.last_name`;
const teamsAgg = sql<string | null>`string_agg(distinct ts.abbrev, ', ' order by ts.abbrev)`;

export function leaderRoutes(db: Kysely<DB>) {
  async function skaters(f: Filters): Promise<LeaderLine[]> {
    const single = f.span === "single";
    const rows = await db
      .selectFrom("mart.skater_season as s")
      .innerJoin("nhl.player as p", "p.player_id", "s.player_id")
      .leftJoin("nhl.team_season as ts", (j) =>
        j.onRef("ts.team_id", "=", "s.team_id").onRef("ts.season_id", "=", "s.season_id"),
      )
      .select([
        "s.player_id",
        name.as("name"),
        "p.position",
        sql<number>`min(s.season_id)`.as("season_id"),
        teamsAgg.as("teams"),
        sql<number>`sum(s.gp)::int`.as("gp"),
        sql<number>`sum(s.goals)::int`.as("goals"),
        sql<number>`sum(s.assists)::int`.as("assists"),
        sql<number>`sum(s.points)::int`.as("points"),
        sql<number>`sum(s.plus_minus)::int`.as("plus_minus"),
        sql<number>`sum(s.pim)::int`.as("pim"),
        sql<number>`sum(s.shots)::int`.as("shots"),
        sql<number | null>`sum(s.hits)::int`.as("hits"),
        sql<number | null>`sum(s.blocks)::int`.as("blocks"),
        sql<number>`sum(s.pp_goals)::int`.as("pp_goals"),
        sql<number | null>`sum(s.toi_seconds)::int`.as("toi"),
      ])
      .where("s.game_type", "=", f.type)
      .$if(f.season !== undefined && f.span === "season", (q) =>
        q.where("s.season_id", "=", n(f.season)),
      )
      .$if(f.team !== undefined, (q) => q.where("s.team_id", "=", n(f.team)))
      .$if(f.pos === "D", (q) => q.where("p.position", "=", "D"))
      .$if(f.pos === "F", (q) => q.where("p.position", "in", ["C", "L", "R"]))
      .groupBy(["s.player_id", "p.first_name", "p.last_name", "p.position"])
      .$if(single, (q) => q.groupBy("s.season_id"))
      .execute();

    const lines = rows.map((r): LeaderLine => ({
      id: n(r.player_id),
      name: r.name,
      teams: r.teams,
      seasonId: single ? r.season_id : null,
      position: r.position,
      gp: r.gp,
      values: {
        points: r.points,
        goals: r.goals,
        assists: r.assists,
        pointsPerGame: roundTo(ratio(r.points, r.gp), "perGame"),
        goalsPerGame: roundTo(ratio(r.goals, r.gp), "perGame"),
        plusMinus: r.plus_minus,
        ppGoals: r.pp_goals,
        shots: r.shots,
        shootingPct: roundTo(pct(r.goals, r.shots), "pct"),
        toiPerGame: roundTo(ratio(r.toi, r.gp), "toi"),
        hits: r.hits,
        blocks: r.blocks,
        pim: r.pim,
      },
    }));
    if (f.span === "season" && f.team === undefined && lines.length > 0) {
      await addSkaterNst(lines, n(f.season), f.type);
    }
    return lines;
  }

  /** NST season columns, joined by NHL player id (NST rows cover every team a player had). */
  async function addSkaterNst(lines: LeaderLine[], season: number, type: number) {
    const [ind, oi, rates] = await Promise.all([
      db
        .selectFrom("nst.skater_season_individual")
        .select([
          "player_id",
          "ixg",
          "faceoffs_won",
          "faceoffs_lost",
          "takeaways",
          "penalties_drawn",
        ])
        .where("season_id", "=", season)
        .where("game_type", "=", type)
        .where("situation", "=", "all")
        .execute(),
      db
        .selectFrom("nst.skater_season_onice")
        .select(["player_id", "cf_pct", "xgf_pct", "hdcf_pct"])
        .where("season_id", "=", season)
        .where("game_type", "=", type)
        .where("situation", "=", "5v5")
        .execute(),
      db
        .selectFrom("mart.skater_analytics")
        .select(["player_id", "points_60", "goals_above_x", "xgf_rel"])
        .where("season_id", "=", season)
        .where("game_type", "=", type)
        .execute(),
    ]);
    const byRates = new Map(rates.map((r) => [r.player_id, r]));
    const byInd = new Map(ind.map((r) => [r.player_id, r]));
    const byOi = new Map(oi.map((r) => [r.player_id, r]));
    for (const l of lines) {
      const i = byInd.get(l.id);
      const o = byOi.get(l.id);
      const a = byRates.get(l.id);
      const faceoffs =
        i?.faceoffs_won == null || i.faceoffs_lost == null
          ? null
          : i.faceoffs_won + i.faceoffs_lost;
      Object.assign(l.values, {
        ixg: roundTo(i?.ixg, "dec1"),
        faceoffs,
        faceoffPct: roundTo(pct(i?.faceoffs_won ?? null, faceoffs), "pct"),
        takeaways: i?.takeaways ?? null,
        penaltiesDrawn: i?.penalties_drawn ?? null,
        cfPct: roundTo(o?.cf_pct, "pct"),
        xgfPct: roundTo(o?.xgf_pct, "pct"),
        hdcfPct: roundTo(o?.hdcf_pct, "pct"),
        points60: roundTo(a?.points_60, "perGame"),
        goalsAboveX: roundTo(a?.goals_above_x, "signed1"),
        xgfRel: roundTo(a?.xgf_rel, "signed1"),
      });
    }
  }

  async function goalies(f: Filters): Promise<LeaderLine[]> {
    const single = f.span === "single";
    const rows = await db
      .selectFrom("mart.goalie_season as g")
      .innerJoin("nhl.player as p", "p.player_id", "g.player_id")
      .leftJoin("nhl.team_season as ts", (j) =>
        j.onRef("ts.team_id", "=", "g.team_id").onRef("ts.season_id", "=", "g.season_id"),
      )
      .select([
        "g.player_id",
        name.as("name"),
        sql<number>`min(g.season_id)`.as("season_id"),
        teamsAgg.as("teams"),
        sql<number>`sum(g.gp)::int`.as("gp"),
        sql<number>`sum(g.starts)::int`.as("starts"),
        sql<number>`sum(g.wins)::int`.as("wins"),
        sql<number>`sum(g.shutouts)::int`.as("shutouts"),
        sql<number>`sum(g.saves)::int`.as("saves"),
        sql<number>`sum(g.shots_against)::int`.as("shots"),
        sql<number>`sum(g.goals_against)::int`.as("ga"),
        sql<number | null>`sum(g.toi_seconds)::int`.as("toi"),
      ])
      .where("g.game_type", "=", f.type)
      .$if(f.season !== undefined && f.span === "season", (q) =>
        q.where("g.season_id", "=", n(f.season)),
      )
      .$if(f.team !== undefined, (q) => q.where("g.team_id", "=", n(f.team)))
      .groupBy(["g.player_id", "p.first_name", "p.last_name"])
      .$if(single, (q) => q.groupBy("g.season_id"))
      .execute();

    const lines = rows.map((r): LeaderLine => ({
      id: n(r.player_id),
      name: r.name,
      teams: r.teams,
      seasonId: single ? r.season_id : null,
      position: "G",
      gp: r.gp,
      values: {
        wins: r.wins,
        svPct: roundTo(ratio(r.saves, r.shots), "rate"),
        gaa: roundTo(r.toi === null ? null : ratio(r.ga * 3600, r.toi), "perGame"),
        shutouts: r.shutouts,
        gp: r.gp,
        starts: r.starts,
        saves: r.saves,
      },
    }));
    if (f.span === "season" && f.team === undefined && lines.length > 0) {
      const nst = await db
        .selectFrom("mart.goalie_analytics as a")
        .leftJoin("nst.goalie_season as g", (j) =>
          j
            .onRef("g.player_id", "=", "a.player_id")
            .onRef("g.season_id", "=", "a.season_id")
            .onRef("g.game_type", "=", "a.game_type")
            .on("g.situation", "=", "all"),
        )
        .select(["a.player_id", "g.gsaa", "a.gsax", "a.hdsv_pct", "a.quality_start_pct"])
        .where("a.season_id", "=", n(f.season))
        .where("a.game_type", "=", f.type)
        .execute();
      const byId = new Map(nst.map((r) => [r.player_id, r]));
      for (const l of lines) {
        const r = byId.get(l.id);
        Object.assign(l.values, {
          gsaa: roundTo(r?.gsaa, "dec1"),
          gsax: roundTo(r?.gsax, "dec1"),
          hdsvPct: roundTo(r?.hdsv_pct, "rate"),
          qualityStartPct: roundTo(r?.quality_start_pct, "pct"),
        });
      }
    }
    return lines;
  }

  async function teams(f: Filters): Promise<LeaderLine[]> {
    const rows = await db
      .selectFrom("mart.team_season as r")
      .innerJoin("nhl.team as t", "t.team_id", "r.team_id")
      .leftJoin("nhl.team_season as ts", (j) =>
        j.onRef("ts.team_id", "=", "r.team_id").onRef("ts.season_id", "=", "r.season_id"),
      )
      .leftJoin("nst.team_season as x", (j) =>
        j
          .onRef("x.team_id", "=", "r.team_id")
          .onRef("x.season_id", "=", "r.season_id")
          .onRef("x.game_type", "=", "r.game_type")
          .on("x.situation", "=", "5v5"),
      )
      .leftJoin("mart.team_analytics as a", (j) =>
        j
          .onRef("a.team_id", "=", "r.team_id")
          .onRef("a.season_id", "=", "r.season_id")
          .onRef("a.game_type", "=", "r.game_type"),
      )
      .select([
        "r.team_id",
        "t.full_name",
        "ts.abbrev",
        "r.season_id",
        "r.gp",
        "r.wins",
        "r.points",
        "r.goals_for",
        "r.goals_against",
        "x.cf_pct",
        "x.xgf_pct",
        "x.hdcf_pct",
        "x.sh_pct",
        "x.sv_pct",
        "x.pdo",
        "a.pp_gf_60",
        "a.pk_ga_60",
      ])
      .where("r.game_type", "=", f.type)
      .$if(f.span === "season", (q) => q.where("r.season_id", "=", n(f.season)))
      .$if(f.team !== undefined, (q) => q.where("r.team_id", "=", n(f.team)))
      .execute();
    return rows.map((r): LeaderLine => {
      const gp = n(r.gp);
      return {
        id: n(r.team_id),
        name: r.full_name,
        teams: r.abbrev,
        seasonId: r.season_id,
        position: null,
        gp,
        values: {
          pointPct: roundTo(ratio(n(r.points), 2 * gp), "rate"),
          points: n(r.points),
          wins: n(r.wins),
          goalsForPerGame: roundTo(ratio(n(r.goals_for), gp), "perGame"),
          goalsAgainstPerGame: roundTo(ratio(n(r.goals_against), gp), "perGame"),
          goalDiff: n(r.goals_for) - n(r.goals_against),
          cfPct: roundTo(r.cf_pct, "pct"),
          xgfPct: roundTo(r.xgf_pct, "pct"),
          hdcfPct: roundTo(r.hdcf_pct, "pct"),
          shPct: roundTo(r.sh_pct, "pct"),
          svPct: roundTo(r.sv_pct == null ? null : r.sv_pct / 100, "rate"),
          pdo: roundTo(r.pdo, "dec3"),
          ppGf60: roundTo(r.pp_gf_60, "perGame"),
          pkGa60: roundTo(r.pk_ga_60, "perGame"),
        },
      };
    });
  }

  function lines(scope: LeaderScope, f: Filters): Promise<LeaderLine[]> {
    switch (scope) {
      case "skaters":
        return skaters(f);
      case "goalies":
        return goalies(f);
      case "teams":
        return teams(f);
      default: {
        const never: never = scope;
        throw new Error(`unknown scope ${String(never)}`);
      }
    }
  }

  function echo(scope: LeaderScope, f: Filters, minGp: number): LeaderQuery {
    return {
      scope,
      span: f.span,
      seasonId: f.season ?? null,
      teamId: f.team ?? null,
      gameType: f.type,
      position: f.pos ?? null,
      minGp,
    };
  }

  return new Hono()
    .get(
      "/:scope",
      zValidator("param", scopeParam),
      zValidator("query", boardsQuery),
      async (c) => {
        const { scope } = c.req.valid("param");
        const q = c.req.valid("query");
        const f = q;
        const bad = problem(scope, f);
        if (bad !== null) return c.json({ error: bad }, 400);
        const all = await lines(scope, f);
        const minGp = f.minGp ?? defaultMinGp(all);
        const body: LeaderBoards = {
          ...echo(scope, f, minGp),
          boards: withData(all, LEADER_CATEGORIES[scope]).map((cat) => ({
            key: cat.key,
            rows: rank(all, cat, minGp, q.top).rows,
          })),
        };
        c.header("Cache-Control", "private, max-age=60, stale-while-revalidate=600");
        return c.json(body);
      },
    )
    .get(
      "/:scope/:stat",
      zValidator("param", statParam),
      zValidator("query", tableQuery),
      async (c) => {
        const { scope, stat } = c.req.valid("param");
        const q = c.req.valid("query");
        const f = q;
        const cat = LEADER_CATEGORIES[scope].find((x) => x.key === stat);
        if (cat === undefined) return c.json({ error: `unknown ${scope} stat ${stat}` }, 404);
        const bad = problem(scope, f);
        if (bad !== null) return c.json({ error: bad }, 400);
        const all = await lines(scope, f);
        const minGp = f.minGp ?? defaultMinGp(all);
        const ranked = rank(all, cat, minGp, q.limit);
        const body: LeaderTable = {
          ...echo(scope, f, minGp),
          stat,
          total: ranked.total,
          rows: ranked.rows,
          columns: withData(all, LEADER_CATEGORIES[scope]).map((x) => x.key),
        };
        c.header("Cache-Control", "private, max-age=60, stale-while-revalidate=600");
        return c.json(body);
      },
    );
}

/** Part over whole on a 0-100 scale, or null without a whole. */
function pct(part: number | null, whole: number | null): number | null {
  const r = ratio(part, whole);
  return r === null ? null : 100 * r;
}
