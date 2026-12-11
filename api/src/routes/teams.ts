import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { gaa, gameTypeQuery, idParam, seasonIdParam, seasonLabel, svPct } from "./params.ts";
import type { TeamSummary, TeamSeasonRecord, TeamDetail, TeamRoster } from "./views.ts";

const n = (v: number | null): number => v ?? 0;

export function teamRoutes(db: Kysely<DB>) {
  async function records(teamId: number, type: number, season?: number) {
    const rows = await db
      .selectFrom("mart.team_season as r")
      .leftJoin("nhl.team_season as ts", (j) =>
        j.onRef("ts.team_id", "=", "r.team_id").onRef("ts.season_id", "=", "r.season_id"),
      )
      .select([
        "r.season_id",
        "ts.abbrev",
        "ts.division",
        "r.gp",
        "r.wins",
        "r.losses",
        "r.ot_losses",
        "r.ties",
        "r.points",
        "r.goals_for",
        "r.goals_against",
      ])
      .where("r.team_id", "=", teamId)
      .where("r.game_type", "=", type)
      .$if(season !== undefined, (q) => q.where("r.season_id", "=", season ?? 0))
      .orderBy("r.season_id", "desc")
      .execute();
    return rows.map((r): TeamSeasonRecord => ({
      seasonId: n(r.season_id),
      label: seasonLabel(n(r.season_id)),
      abbrev: r.abbrev,
      division: r.division,
      gp: n(r.gp),
      wins: n(r.wins),
      losses: n(r.losses),
      otLosses: n(r.ot_losses),
      ties: n(r.ties),
      points: n(r.points),
      goalsFor: n(r.goals_for),
      goalsAgainst: n(r.goals_against),
    }));
  }

  return new Hono()
    .get("/", async (c) => {
      const rows = await db
        .selectFrom("nhl.team as t")
        .leftJoin("nhl.team_season as ts", "ts.team_id", "t.team_id")
        .select([
          "t.team_id",
          "t.full_name",
          sql<string | null>`(array_agg(ts.abbrev order by ts.season_id desc))[1]`.as("abbrev"),
          sql<number | null>`min(ts.season_id)`.as("first"),
          sql<number | null>`max(ts.season_id)`.as("last"),
        ])
        .groupBy(["t.team_id", "t.full_name"])
        .orderBy("t.full_name")
        .execute();
      const body: TeamSummary[] = rows.map((r) => ({
        teamId: r.team_id,
        name: r.full_name,
        abbrev: r.abbrev,
        firstSeason: r.first,
        lastSeason: r.last,
      }));
      return c.json(body);
    })
    .get("/:id", zValidator("param", idParam), zValidator("query", gameTypeQuery), async (c) => {
      const { id } = c.req.valid("param");
      const { type } = c.req.valid("query");
      const team = await db
        .selectFrom("nhl.team")
        .select(["team_id", "full_name"])
        .where("team_id", "=", id)
        .executeTakeFirst();
      if (team === undefined) return c.json({ error: "team not found" }, 404);
      const body: TeamDetail = {
        teamId: team.team_id,
        name: team.full_name,
        gameType: type,
        seasons: await records(id, type),
      };
      return c.json(body);
    })
    .get(
      "/:id/seasons/:season",
      zValidator("param", seasonIdParam),
      zValidator("query", gameTypeQuery),
      async (c) => {
        const { id, season } = c.req.valid("param");
        const { type } = c.req.valid("query");
        const team = await db
          .selectFrom("nhl.team")
          .select(["team_id", "full_name"])
          .where("team_id", "=", id)
          .executeTakeFirst();
        if (team === undefined) return c.json({ error: "team not found" }, 404);

        const skaters = await db
          .selectFrom("mart.skater_season as s")
          .innerJoin("nhl.player as p", "p.player_id", "s.player_id")
          .select([
            "s.player_id",
            sql<string>`p.first_name || ' ' || p.last_name`.as("name"),
            "p.position",
            "s.gp",
            "s.goals",
            "s.assists",
            "s.points",
            "s.plus_minus",
            "s.pim",
            "s.shots",
            "s.toi_seconds",
          ])
          .where("s.team_id", "=", id)
          .where("s.season_id", "=", season)
          .where("s.game_type", "=", type)
          .orderBy("s.points", "desc")
          .orderBy("s.goals", "desc")
          .execute();

        const goalies = await db
          .selectFrom("mart.goalie_season as g")
          .innerJoin("nhl.player as p", "p.player_id", "g.player_id")
          .select([
            "g.player_id",
            sql<string>`p.first_name || ' ' || p.last_name`.as("name"),
            "g.gp",
            "g.wins",
            "g.losses",
            "g.ot_losses",
            "g.shutouts",
            "g.saves",
            "g.shots_against",
            "g.goals_against",
            "g.toi_seconds",
          ])
          .where("g.team_id", "=", id)
          .where("g.season_id", "=", season)
          .where("g.game_type", "=", type)
          .orderBy("g.gp", "desc")
          .execute();

        const body: TeamRoster = {
          teamId: team.team_id,
          name: team.full_name,
          seasonId: season,
          label: seasonLabel(season),
          gameType: type,
          record: (await records(id, type, season))[0] ?? null,
          skaters: skaters.map((s) => ({
            playerId: n(s.player_id),
            name: s.name,
            position: s.position,
            gp: n(s.gp),
            goals: n(s.goals),
            assists: n(s.assists),
            points: n(s.points),
            plusMinus: n(s.plus_minus),
            pim: n(s.pim),
            shots: n(s.shots),
            toiPerGame:
              s.toi_seconds !== null && n(s.gp) > 0 ? Math.round(s.toi_seconds / n(s.gp)) : null,
          })),
          goalies: goalies.map((g) => ({
            playerId: n(g.player_id),
            name: g.name,
            gp: n(g.gp),
            wins: n(g.wins),
            losses: n(g.losses),
            otLosses: n(g.ot_losses),
            shutouts: n(g.shutouts),
            svPct: svPct(n(g.saves), n(g.shots_against)),
            gaa: gaa(n(g.goals_against), g.toi_seconds),
          })),
        };
        return c.json(body);
      },
    );
}
