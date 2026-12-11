import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import { gaa, gameTypeQuery, seasonLabel, svPct } from "./params.ts";
import type { SeasonSummary, SeasonDetail } from "./views.ts";

const seasonParam = z.object({ season: z.coerce.number().int().min(19000000).max(30000000) });
const LEADERS = 10;

export function seasonRoutes(db: Kysely<DB>) {
  return new Hono()
    .get("/", async (c) => {
      const rows = await db
        .selectFrom("nhl.season as s")
        .leftJoin("mart.team_season as t", (j) =>
          j.onRef("t.season_id", "=", "s.season_id").on("t.game_type", "=", 2),
        )
        .select([
          "s.season_id",
          "s.regular_season_games",
          sql<number>`count(t.team_id)::int`.as("teams"),
          sql<number>`coalesce(sum(t.gp), 0)::int / 2`.as("games"),
        ])
        .groupBy(["s.season_id", "s.regular_season_games"])
        .orderBy("s.season_id", "desc")
        .execute();
      const body: SeasonSummary[] = rows.map((r) => ({
        seasonId: r.season_id,
        label: seasonLabel(r.season_id),
        teams: r.teams,
        gamesLoaded: r.games,
        gamesPerTeam: r.regular_season_games,
      }));
      return c.json(body);
    })
    .get(
      "/:season",
      zValidator("param", seasonParam),
      zValidator("query", gameTypeQuery),
      async (c) => {
        const { season } = c.req.valid("param");
        const { type } = c.req.valid("query");

        const standings = await db
          .selectFrom("mart.team_season as r")
          .innerJoin("nhl.team as t", "t.team_id", "r.team_id")
          .leftJoin("nhl.team_season as ts", (j) =>
            j.onRef("ts.team_id", "=", "r.team_id").onRef("ts.season_id", "=", "r.season_id"),
          )
          .select([
            "r.team_id",
            "t.full_name",
            "ts.abbrev",
            "ts.conference",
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
          .where("r.season_id", "=", season)
          .where("r.game_type", "=", type)
          .orderBy("r.points", "desc")
          .orderBy("r.wins", "desc")
          .orderBy(sql`r.goals_for - r.goals_against`, "desc")
          .execute();

        const skaters = await db
          .selectFrom("mart.skater_season as s")
          .innerJoin("nhl.player as p", "p.player_id", "s.player_id")
          .leftJoin("nhl.team_season as ts", (j) =>
            j.onRef("ts.team_id", "=", "s.team_id").onRef("ts.season_id", "=", "s.season_id"),
          )
          .select([
            "s.player_id",
            sql<string>`p.first_name || ' ' || p.last_name`.as("name"),
            sql<string>`string_agg(coalesce(ts.abbrev, '?'), ', ' order by ts.abbrev)`.as("teams"),
            sql<number>`sum(s.gp)::int`.as("gp"),
            sql<number>`sum(s.goals)::int`.as("goals"),
            sql<number>`sum(s.assists)::int`.as("assists"),
            sql<number>`sum(s.points)::int`.as("points"),
          ])
          .where("s.season_id", "=", season)
          .where("s.game_type", "=", type)
          .groupBy(["s.player_id", "p.first_name", "p.last_name"])
          .orderBy("points", "desc")
          .orderBy("goals", "desc")
          .limit(LEADERS)
          .execute();

        // Goalies with at least a quarter of the busiest goalie's games, by save percentage.
        const goalies = await db
          .with("g", (q) =>
            q
              .selectFrom("mart.goalie_season as s")
              .leftJoin("nhl.team_season as ts", (j) =>
                j.onRef("ts.team_id", "=", "s.team_id").onRef("ts.season_id", "=", "s.season_id"),
              )
              .select([
                "s.player_id",
                sql<string>`string_agg(coalesce(ts.abbrev, '?'), ', ' order by ts.abbrev)`.as(
                  "teams",
                ),
                sql<number>`sum(s.gp)::int`.as("gp"),
                sql<number>`sum(s.wins)::int`.as("wins"),
                sql<number>`sum(s.saves)::int`.as("saves"),
                sql<number>`sum(s.shots_against)::int`.as("shots"),
                sql<number>`sum(s.goals_against)::int`.as("ga"),
                sql<number | null>`sum(s.toi_seconds)::int`.as("toi"),
              ])
              .where("s.season_id", "=", season)
              .where("s.game_type", "=", type)
              .groupBy("s.player_id"),
          )
          .selectFrom("g")
          .innerJoin("nhl.player as p", "p.player_id", "g.player_id")
          .select([
            "g.player_id",
            sql<string>`p.first_name || ' ' || p.last_name`.as("name"),
            "g.teams",
            "g.gp",
            "g.wins",
            "g.saves",
            "g.shots",
            "g.ga",
            "g.toi",
          ])
          .where(sql<boolean>`g.gp * 4 >= (select max(gp) from g)`)
          .where("g.shots", ">", 0)
          .orderBy(sql`g.saves::float / g.shots`, "desc")
          .limit(LEADERS)
          .execute();

        const body: SeasonDetail = {
          seasonId: season,
          label: seasonLabel(season),
          gameType: type,
          standings: standings.map((r) => ({
            teamId: r.team_id ?? 0,
            name: r.full_name,
            abbrev: r.abbrev,
            conference: r.conference,
            division: r.division,
            gp: r.gp ?? 0,
            wins: r.wins ?? 0,
            losses: r.losses ?? 0,
            otLosses: r.ot_losses ?? 0,
            ties: r.ties ?? 0,
            points: r.points ?? 0,
            goalsFor: r.goals_for ?? 0,
            goalsAgainst: r.goals_against ?? 0,
          })),
          pointsLeaders: skaters.map((s) => ({
            playerId: s.player_id ?? 0,
            name: s.name,
            teams: s.teams,
            gp: s.gp,
            goals: s.goals,
            assists: s.assists,
            points: s.points,
          })),
          goalieLeaders: goalies.map((g) => ({
            playerId: g.player_id ?? 0,
            name: g.name,
            teams: g.teams,
            gp: g.gp,
            wins: g.wins,
            svPct: svPct(g.saves, g.shots),
            gaa: gaa(g.ga, g.toi),
          })),
        };
        return c.json(body);
      },
    );
}
