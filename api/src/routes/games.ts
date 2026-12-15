import { zValidator } from "@hono/zod-validator";
import type { DB, JsonValue } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import type {
  CalendarGame,
  GameCalendar,
  GameDetail,
  GameGoalie,
  GamePlayerRef,
  GameResult,
  GameShifts,
  GameSkater,
  GameSide,
  GoalEvent,
  LineupGroup,
  LineupPlayer,
  PenaltyEvent,
  PeriodLine,
  PlayerGameLine,
  ShiftEvent,
  ShiftPeriod,
  ShiftPlayer,
  ShootoutAttempt,
  ShotPoint,
  Strength,
  TeamLineup,
  TeamStatLine,
} from "./game-views.ts";
import { gameTypeQuery, idParam, seasonLabel, svPct } from "./params.ts";

/** Regular season and playoffs; preseason and All-Star games stay off the calendars. */
const CALENDAR_TYPES = [2, 3];
/** First season with a loser point for overtime losses. */
const OTL_FROM = 19992000;

const seasonQuery = z.object({
  season: z.coerce
    .number()
    .int()
    .refine((s) => s > 19000000 && s < 30000000, "season id like 20242025")
    .optional(),
});

const lineupQuery = gameTypeQuery.extend({
  season: z.coerce
    .number()
    .int()
    .refine((s) => s > 19000000 && s < 30000000, "season id like 20242025"),
});

/** Regulation period length, seconds. */
const PERIOD_S = 20 * 60;

/** Row group from an NHL position code (C, L, R, D, G). */
export function groupOf(position: string | null): LineupGroup {
  return position === "G" ? "G" : position === "D" ? "D" : "F";
}

const GROUP_ORDER: Record<LineupGroup, number> = { F: 0, D: 1, G: 2 };

/** Shift chart periods: regulation runs 20:00; overtime runs to its last shift's end. */
export function shiftPeriods(
  shifts: { period: number; end_s: number }[],
  gameType: number,
): ShiftPeriod[] {
  const ends = new Map<number, number>();
  for (const s of shifts) ends.set(s.period, Math.max(ends.get(s.period) ?? 0, s.end_s));
  return [...ends.entries()]
    .sort(([a], [b]) => a - b)
    .map(([period, end]) => ({
      period,
      label: periodLabel(period, period <= 3 ? "REG" : "OT", gameType),
      length: period <= 3 ? Math.max(PERIOD_S, end) : end,
    }));
}

const n = (v: number | null | undefined): number => v ?? 0;
const sumOrNull = (vals: (number | null)[]): number | null =>
  vals.every((v) => v === null) ? null : vals.reduce<number>((a, v) => a + n(v), 0);

/** "1st", "OT", "2OT" (playoffs), "SO". */
export function periodLabel(period: number, periodType: string, gameType: number): string {
  if (periodType === "SO") return "SO";
  if (period <= 3) return ["1st", "2nd", "3rd"][period - 1] ?? String(period);
  if (gameType === 3 && period > 4) return `${String(period - 3)}OT`;
  return "OT";
}

/** Result for `teamId` from a final score; null until final. */
export function resultFor(
  teamId: number,
  g: {
    home_team_id: number;
    home_score: number | null;
    away_score: number | null;
    last_period_type: string | null;
    game_type: number;
    season_id: number;
  },
): GameResult | null {
  if (g.home_score === null || g.away_score === null) return null;
  const home = teamId === g.home_team_id;
  const own = home ? g.home_score : g.away_score;
  const opp = home ? g.away_score : g.home_score;
  if (own === opp) return "T";
  if (own > opp) return "W";
  const extra = g.last_period_type === "OT" || g.last_period_type === "SO";
  return extra && g.game_type === 2 && g.season_id >= OTL_FROM ? "OTL" : "L";
}

/** Goal strength for the scoring team from an NHL situationCode (away G, away skaters, home
 * skaters, home G). */
export function strengthOf(situation: string | null, scorerIsHome: boolean): Strength | null {
  if (situation === null || !/^\d{4}$/.test(situation)) return null;
  const [awayG, awayS, homeS, homeG] = situation.split("").map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const own = scorerIsHome ? homeS : awayS;
  const opp = scorerIsHome ? awayS : homeS;
  const oppGoalie = scorerIsHome ? awayG : homeG;
  if (oppGoalie === 0) return "EN";
  if (own > opp) return "PP";
  if (own < opp) return "SH";
  return "EV";
}

function detail(d: JsonValue | null, key: string): JsonValue | undefined {
  return d !== null && typeof d === "object" && !Array.isArray(d) ? d[key] : undefined;
}
function detailNum(d: JsonValue | null, key: string): number | null {
  const v = detail(d, key);
  return typeof v === "number" ? v : null;
}
function detailStr(d: JsonValue | null, key: string): string | null {
  const v = detail(d, key);
  return typeof v === "string" ? v : null;
}

function iso(v: Date | null): string | null {
  return v === null ? null : v.toISOString();
}

export function gameRoutes(db: Kysely<DB>) {
  /** Games with both sides, filtered by `where`. */
  /** Games with both sides; callers add the filter. */
  function games() {
    return db
      .selectFrom("nhl.game as g")
      .innerJoin("nhl.team as h", "h.team_id", "g.home_team_id")
      .innerJoin("nhl.team as a", "a.team_id", "g.away_team_id")
      .leftJoin("nhl.team_season as hs", (j) =>
        j.onRef("hs.team_id", "=", "g.home_team_id").onRef("hs.season_id", "=", "g.season_id"),
      )
      .leftJoin("nhl.team_season as as", (j) =>
        j.onRef("as.team_id", "=", "g.away_team_id").onRef("as.season_id", "=", "g.season_id"),
      )
      .select([
        "g.game_id",
        "g.season_id",
        "g.game_type",
        sql<string>`to_char(g.game_date, 'YYYY-MM-DD')`.as("date"),
        "g.start_time_utc",
        "g.game_state",
        "g.last_period_type",
        "g.venue",
        "g.special_event",
        "g.home_team_id",
        "g.away_team_id",
        "g.home_score",
        "g.away_score",
        "h.full_name as home_name",
        "a.full_name as away_name",
        "hs.abbrev as home_abbrev",
        "as.abbrev as away_abbrev",
        sql<boolean>`exists (select 1 from nhl.skater_game_stats s where s.game_id = g.game_id)`.as(
          "loaded",
        ),
      ])
      .orderBy("g.game_date")
      .orderBy("g.start_time_utc")
      .orderBy("g.game_id");
  }
  type GameRow = Awaited<ReturnType<ReturnType<typeof games>["execute"]>>[number];

  const sides = (r: GameRow): { home: GameSide; away: GameSide } => ({
    home: {
      teamId: r.home_team_id,
      name: r.home_name,
      abbrev: r.home_abbrev,
      score: r.home_score,
    },
    away: {
      teamId: r.away_team_id,
      name: r.away_name,
      abbrev: r.away_abbrev,
      score: r.away_score,
    },
  });

  const calendarGame = (r: GameRow, teamId: number): CalendarGame => ({
    gameId: r.game_id,
    date: r.date,
    startTimeUtc: iso(r.start_time_utc),
    gameType: r.game_type,
    state: r.game_state,
    lastPeriodType: r.last_period_type,
    ...sides(r),
    teamId,
    result: resultFor(teamId, r),
    loaded: r.loaded,
  });

  /** The season to open: the newest one under way (not just scheduled far ahead). */
  function pickSeason(seasons: { season_id: number; first: string }[]): number | null {
    const soon = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    return (seasons.find((s) => s.first <= soon) ?? seasons[0])?.season_id ?? null;
  }

  return new Hono()
    .get(
      "/teams/:id",
      zValidator("param", idParam),
      zValidator("query", seasonQuery),
      async (c) => {
        const { id } = c.req.valid("param");
        const team = await db
          .selectFrom("nhl.team")
          .select(["team_id", "full_name"])
          .where("team_id", "=", id)
          .executeTakeFirst();
        if (team === undefined) return c.json({ error: "team not found" }, 404);
        const seasons = await db
          .selectFrom("nhl.game")
          .select(["season_id", sql<string>`to_char(min(game_date), 'YYYY-MM-DD')`.as("first")])
          .where((eb) => eb.or([eb("home_team_id", "=", id), eb("away_team_id", "=", id)]))
          .where("game_type", "in", CALENDAR_TYPES)
          .groupBy("season_id")
          .orderBy("season_id", "desc")
          .execute();
        const season = c.req.valid("query").season ?? pickSeason(seasons);
        const rows =
          season === null
            ? []
            : await games()
                .where("g.season_id", "=", season)
                .where("g.game_type", "in", CALENDAR_TYPES)
                .where((eb) =>
                  eb.or([eb("g.home_team_id", "=", id), eb("g.away_team_id", "=", id)]),
                )
                .execute();
        const body: GameCalendar = {
          kind: "team",
          id,
          name: team.full_name,
          seasons: seasons.map((s) => s.season_id),
          seasonId: season,
          label: season === null ? null : seasonLabel(season),
          games: rows.map((r) => calendarGame(r, id)),
        };
        return c.json(body);
      },
    )
    .get(
      "/players/:id",
      zValidator("param", idParam),
      zValidator("query", seasonQuery),
      async (c) => {
        const { id } = c.req.valid("param");
        const player = await db
          .selectFrom("nhl.player")
          .select(["player_id", sql<string>`first_name || ' ' || last_name`.as("name")])
          .where("player_id", "=", id)
          .executeTakeFirst();
        if (player === undefined) return c.json({ error: "player not found" }, 404);

        const appearances = db
          .selectFrom("nhl.skater_game_stats")
          .select(["game_id", "team_id"])
          .where("player_id", "=", id)
          .unionAll(
            db
              .selectFrom("nhl.goalie_game_stats")
              .select(["game_id", "team_id"])
              .where("player_id", "=", id),
          );
        const seasons = await db
          .selectFrom(appearances.as("x"))
          .innerJoin("nhl.game as g", "g.game_id", "x.game_id")
          .select(["g.season_id", sql<string>`to_char(min(g.game_date), 'YYYY-MM-DD')`.as("first")])
          .where("g.game_type", "in", CALENDAR_TYPES)
          .groupBy("g.season_id")
          .orderBy("g.season_id", "desc")
          .execute();
        const season = c.req.valid("query").season ?? pickSeason(seasons);

        let list: CalendarGame[] = [];
        if (season !== null) {
          // Each team the player dressed for that season, from first to last game with it; the
          // latest team also runs to the end of the schedule, so upcoming games show.
          const stints = await db
            .selectFrom(appearances.as("x"))
            .innerJoin("nhl.game as g", "g.game_id", "x.game_id")
            .select([
              "x.team_id",
              sql<string>`to_char(min(g.game_date), 'YYYY-MM-DD')`.as("first"),
              sql<string>`to_char(max(g.game_date), 'YYYY-MM-DD')`.as("last"),
            ])
            .where("g.season_id", "=", season)
            .where("g.game_type", "in", CALENDAR_TYPES)
            .groupBy("x.team_id")
            .orderBy("last", "desc")
            .execute();
          if (stints.length > 0) {
            const rows = await games()
              .where("g.season_id", "=", season)
              .where("g.game_type", "in", CALENDAR_TYPES)
              .where((eb) =>
                eb.or(
                  stints.map((s, i) =>
                    eb.and([
                      eb.or([
                        eb("g.home_team_id", "=", s.team_id),
                        eb("g.away_team_id", "=", s.team_id),
                      ]),
                      eb(sql`g.game_date`, ">=", sql`${s.first}::date`),
                      ...(i === 0 ? [] : [eb(sql`g.game_date`, "<=", sql`${s.last}::date`)]),
                    ]),
                  ),
                ),
              )
              .execute();
            const ids = rows.map((r) => r.game_id);
            const [skaterLines, goalieLines] = await Promise.all([
              db
                .selectFrom("nhl.skater_game_stats")
                .selectAll()
                .where("player_id", "=", id)
                .where("game_id", "in", ids)
                .execute(),
              db
                .selectFrom("nhl.goalie_game_stats")
                .selectAll()
                .where("player_id", "=", id)
                .where("game_id", "in", ids)
                .execute(),
            ]);
            const lines = new Map<number, { team: number; line: PlayerGameLine }>();
            for (const s of skaterLines)
              lines.set(s.game_id, {
                team: s.team_id,
                line: {
                  kind: "skater",
                  goals: n(s.goals),
                  assists: n(s.assists),
                  points: n(s.points),
                  plusMinus: n(s.plus_minus),
                  shots: n(s.shots),
                  pim: n(s.pim),
                  toi: s.toi_seconds,
                },
              });
            // A dressed backup who never went in has a zero line: that's a game not played.
            for (const g of goalieLines.filter(
              (x) => n(x.toi_seconds) > 0 || n(x.shots_against) > 0,
            ))
              lines.set(g.game_id, {
                team: g.team_id,
                line: {
                  kind: "goalie",
                  decision: g.decision,
                  shotsAgainst: n(g.shots_against),
                  saves: n(g.saves),
                  goalsAgainst: n(g.goals_against),
                  toi: g.toi_seconds,
                },
              });
            const stintTeams = new Set(stints.map((s) => s.team_id));
            const seen = new Set<number>();
            for (const r of rows) {
              if (seen.has(r.game_id)) continue;
              seen.add(r.game_id);
              const own = lines.get(r.game_id);
              const team =
                own?.team ?? (stintTeams.has(r.home_team_id) ? r.home_team_id : r.away_team_id);
              list.push({ ...calendarGame(r, team), line: own?.line ?? null });
            }
          }
        }
        list = list.sort((a, b) => a.date.localeCompare(b.date) || a.gameId - b.gameId);
        const body: GameCalendar = {
          kind: "player",
          id,
          name: player.name,
          seasons: seasons.map((s) => s.season_id),
          seasonId: season,
          label: season === null ? null : seasonLabel(season),
          games: list,
        };
        return c.json(body);
      },
    )
    .get(
      "/teams/:id/lineup",
      zValidator("param", idParam),
      zValidator("query", lineupQuery),
      async (c) => {
        const { id } = c.req.valid("param");
        const { season, type } = c.req.valid("query");
        const team = await db
          .selectFrom("nhl.team")
          .select(["team_id", "full_name"])
          .where("team_id", "=", id)
          .executeTakeFirst();
        if (team === undefined) return c.json({ error: "team not found" }, 404);
        // Only games with this team's box score: an unloaded game would read as a scratch.
        const rows = await games()
          .where("g.season_id", "=", season)
          .where("g.game_type", "=", type)
          .where((eb) => eb.or([eb("g.home_team_id", "=", id), eb("g.away_team_id", "=", id)]))
          .where((eb) =>
            eb.exists(
              eb
                .selectFrom("nhl.skater_game_stats as s")
                .select("s.game_id")
                .whereRef("s.game_id", "=", "g.game_id")
                .where("s.team_id", "=", id),
            ),
          )
          .execute();
        const ids = rows.map((r) => r.game_id);
        const [skaterLines, goalieLines] =
          ids.length === 0
            ? [[], []]
            : await Promise.all([
                db
                  .selectFrom("nhl.skater_game_stats as s")
                  .leftJoin("nhl.player as p", "p.player_id", "s.player_id")
                  .select([
                    "s.player_id",
                    "s.game_id",
                    "s.toi_seconds",
                    "p.position",
                    sql<string | null>`p.first_name || ' ' || p.last_name`.as("name"),
                  ])
                  .where("s.team_id", "=", id)
                  .where("s.game_id", "in", ids)
                  .execute(),
                db
                  .selectFrom("nhl.goalie_game_stats as s")
                  .leftJoin("nhl.player as p", "p.player_id", "s.player_id")
                  .select([
                    "s.player_id",
                    "s.game_id",
                    "s.toi_seconds",
                    sql<string>`'G'`.as("position"),
                    sql<string | null>`p.first_name || ' ' || p.last_name`.as("name"),
                  ])
                  .where("s.team_id", "=", id)
                  .where("s.game_id", "in", ids)
                  .execute(),
              ]);
        const column = new Map(ids.map((g, i) => [g, i]));
        const players = new Map<number, LineupPlayer>();
        const gp = new Map<number, number>();
        const total = new Map<number, number>();
        for (const l of [...skaterLines, ...goalieLines]) {
          let p = players.get(l.player_id);
          if (p === undefined) {
            p = {
              playerId: l.player_id,
              name: l.name ?? `#${String(l.player_id)}`,
              position: l.position,
              group: groupOf(l.position),
              games: ids.map(() => null),
            };
            players.set(l.player_id, p);
          }
          const i = column.get(l.game_id);
          if (i === undefined) continue;
          p.games[i] = { toi: l.toi_seconds };
          // A dressed backup goalie with no ice time is in the lineup but didn't play.
          if (p.group !== "G" || n(l.toi_seconds) > 0)
            gp.set(p.playerId, (gp.get(p.playerId) ?? 0) + 1);
          total.set(p.playerId, (total.get(p.playerId) ?? 0) + n(l.toi_seconds));
        }
        const body: TeamLineup = {
          teamId: id,
          name: team.full_name,
          seasonId: season,
          label: seasonLabel(season),
          gameType: type,
          games: rows.map((r) => {
            const home = r.home_team_id === id;
            return {
              gameId: r.game_id,
              date: r.date,
              home,
              opponent:
                (home ? r.away_abbrev : r.home_abbrev) ?? (home ? r.away_name : r.home_name),
              result: resultFor(id, r),
            };
          }),
          players: [...players.values()].sort(
            (a, b) =>
              GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
              (gp.get(b.playerId) ?? 0) - (gp.get(a.playerId) ?? 0) ||
              (total.get(b.playerId) ?? 0) - (total.get(a.playerId) ?? 0),
          ),
        };
        return c.json(body);
      },
    )
    .get("/:id/shifts", zValidator("param", idParam), async (c) => {
      const { id } = c.req.valid("param");
      const g = await games().where("g.game_id", "=", id).executeTakeFirst();
      if (g === undefined) return c.json({ error: "game not found" }, 404);
      const [shiftRows, plays] = await Promise.all([
        db
          .selectFrom("nhl.shift as s")
          .leftJoin("nhl.player as p", "p.player_id", "s.player_id")
          .select([
            "s.player_id",
            "s.team_id",
            "s.period",
            "s.start_s",
            "s.end_s",
            "s.duration_s",
            "p.position",
            sql<string | null>`p.first_name || ' ' || p.last_name`.as("name"),
          ])
          .where("s.game_id", "=", id)
          // A regular-season period past overtime is the shootout, which has no shifts to show.
          .$if(g.game_type !== 3, (q) => q.where("s.period", "<=", 4))
          .orderBy("s.period")
          .orderBy("s.start_s")
          .execute(),
        db
          .selectFrom("nhl.play_event")
          .select([
            "period",
            "time_in_period_s",
            "type_desc",
            "situation_code",
            "event_owner_team_id",
            "player_1_id",
            "player_3_id",
            "details",
          ])
          .where("game_id", "=", id)
          .where("type_desc", "in", ["goal", "penalty"])
          .where("period_type", "!=", "SO")
          .orderBy("sort_order")
          .execute(),
      ]);

      const players = new Map<number, ShiftPlayer>();
      const teamOf = new Map<number, number>();
      for (const s of shiftRows) {
        let p = players.get(s.player_id);
        if (p === undefined) {
          p = {
            playerId: s.player_id,
            name: s.name ?? `#${String(s.player_id)}`,
            position: s.position,
            group: groupOf(s.position),
            toi: 0,
            shifts: [],
          };
          players.set(s.player_id, p);
          teamOf.set(s.player_id, s.team_id);
        }
        p.toi += s.duration_s;
        p.shifts.push({ period: s.period, start: s.start_s, end: s.end_s });
      }
      const side = (team: number) =>
        [...players.values()]
          .filter((p) => teamOf.get(p.playerId) === team)
          .sort((a, b) => GROUP_ORDER[a.group] - GROUP_ORDER[b.group] || b.toi - a.toi);

      const names = new Map([...players.values()].map((p) => [p.playerId, p.name]));
      const missing = plays
        .map((p) => p.player_1_id ?? p.player_3_id)
        .filter((pid): pid is number => pid !== null && !names.has(pid));
      if (missing.length > 0) {
        const extra = await db
          .selectFrom("nhl.player")
          .select(["player_id", sql<string>`first_name || ' ' || last_name`.as("name")])
          .where("player_id", "in", missing)
          .execute();
        for (const r of extra) names.set(r.player_id, r.name);
      }
      const who = (pid: number | null) => (pid === null ? null : (names.get(pid) ?? null));
      const events: ShiftEvent[] = plays
        .filter((p) => g.game_type === 3 || p.period <= 4)
        .map((p) => {
          if (p.type_desc === "goal") {
            const strength = strengthOf(p.situation_code, p.event_owner_team_id === g.home_team_id);
            const scorer = who(p.player_1_id);
            return {
              kind: "goal",
              period: p.period,
              time: p.time_in_period_s,
              teamId: p.event_owner_team_id,
              label: `Goal${scorer === null ? "" : `, ${scorer}`}${strength !== null && strength !== "EV" ? ` (${strength})` : ""}`,
            };
          }
          const player = who(p.player_1_id ?? p.player_3_id);
          const minutes = detailNum(p.details, "duration");
          const infraction = detailStr(p.details, "descKey")?.replace(/-/g, " ");
          const what = [minutes === null ? null : `${String(minutes)} min`, infraction ?? null]
            .filter((x) => x !== null)
            .join(" ");
          return {
            kind: "penalty",
            period: p.period,
            time: p.time_in_period_s,
            teamId: p.event_owner_team_id,
            label: ["Penalty", player ?? "bench", what].filter((x) => x !== "").join(", "),
          };
        });

      const body: GameShifts = {
        gameId: g.game_id,
        gameType: g.game_type,
        ...sides(g),
        // Overtime ends with the winning goal, which can come after the last shift change.
        periods: shiftPeriods(
          [...shiftRows, ...events.map((e) => ({ period: e.period, end_s: e.time }))],
          g.game_type,
        ),
        players: { home: side(g.home_team_id), away: side(g.away_team_id) },
        events,
      };
      return c.json(body);
    })
    .get("/:id", zValidator("param", idParam), async (c) => {
      const { id } = c.req.valid("param");
      const g = await games().where("g.game_id", "=", id).executeTakeFirst();
      if (g === undefined) return c.json({ error: "game not found" }, 404);

      const [skaterRows, goalieRows, plays, shiftRows] = await Promise.all([
        db
          .selectFrom("nhl.skater_game_stats as s")
          .leftJoin("nhl.player as p", "p.player_id", "s.player_id")
          .select([
            "s.player_id",
            "s.team_id",
            "s.goals",
            "s.assists",
            "s.points",
            "s.plus_minus",
            "s.pim",
            "s.shots",
            "s.hits",
            "s.blocks",
            "s.pp_goals",
            "s.faceoff_win_pct",
            "s.toi_seconds",
            "p.position",
            sql<string | null>`p.first_name || ' ' || p.last_name`.as("name"),
          ])
          .where("s.game_id", "=", id)
          .orderBy("s.points", "desc")
          .orderBy("s.goals", "desc")
          .orderBy("s.toi_seconds", "desc")
          .execute(),
        db
          .selectFrom("nhl.goalie_game_stats as s")
          .leftJoin("nhl.player as p", "p.player_id", "s.player_id")
          .select([
            "s.player_id",
            "s.team_id",
            "s.starter",
            "s.decision",
            "s.shots_against",
            "s.saves",
            "s.goals_against",
            "s.toi_seconds",
            sql<string | null>`p.first_name || ' ' || p.last_name`.as("name"),
          ])
          .where("s.game_id", "=", id)
          // Leave out a dressed backup who never went in.
          .where((eb) => eb.or([eb("s.toi_seconds", ">", 0), eb("s.shots_against", ">", 0)]))
          .orderBy("s.starter", "desc")
          .orderBy("s.toi_seconds", "desc")
          .execute(),
        db
          .selectFrom("nhl.play_event")
          .select([
            "period",
            "period_type",
            "time_in_period_s",
            "situation_code",
            "type_desc",
            "x",
            "y",
            "event_owner_team_id",
            "player_1_id",
            "player_2_id",
            "player_3_id",
            "shot_type",
            "details",
          ])
          .where("game_id", "=", id)
          .orderBy("sort_order")
          .execute(),
        db
          .selectFrom("nhl.shift")
          .select(["player_id", sql<number>`count(*)::int`.as("shifts")])
          .where("game_id", "=", id)
          .groupBy("player_id")
          .execute(),
      ]);

      // Names for everyone in the events (some, like bench-minor servers, have no box line).
      const names = new Map<number, string>();
      for (const r of [...skaterRows, ...goalieRows])
        if (r.name !== null) names.set(r.player_id, r.name);
      const missing = new Set<number>();
      for (const p of plays) {
        for (const pid of [p.player_1_id, p.player_2_id, p.player_3_id])
          if (pid !== null && !names.has(pid)) missing.add(pid);
        const shooter = detailNum(p.details, "shootingPlayerId");
        if (shooter !== null && !names.has(shooter)) missing.add(shooter);
      }
      if (missing.size > 0) {
        const extra = await db
          .selectFrom("nhl.player")
          .select(["player_id", sql<string>`first_name || ' ' || last_name`.as("name")])
          .where("player_id", "in", [...missing])
          .execute();
        for (const r of extra) names.set(r.player_id, r.name);
      }
      const ref = (pid: number | null, total: number | null = null): GamePlayerRef | null =>
        pid === null ? null : { playerId: pid, name: names.get(pid) ?? `#${String(pid)}`, total };

      const home = g.home_team_id;
      const away = g.away_team_id;
      const label = (p: { period: number; period_type: string }) =>
        periodLabel(p.period, p.period_type, g.game_type);

      // Period lines: goals and shots on goal by period, shootout left out.
      const periods: PeriodLine[] = [];
      const periodOf = new Map<string, PeriodLine>();
      for (const p of plays) {
        if (p.period_type === "SO") continue;
        const key = label(p);
        let line = periodOf.get(key);
        if (line === undefined) {
          line = { period: key, home: { goals: 0, shots: 0 }, away: { goals: 0, shots: 0 } };
          periodOf.set(key, line);
          periods.push(line);
        }
        const side =
          p.event_owner_team_id === home
            ? line.home
            : p.event_owner_team_id === away
              ? line.away
              : null;
        if (side === null) continue;
        if (p.type_desc === "goal") {
          side.goals += 1;
          side.shots += 1;
        } else if (p.type_desc === "shot-on-goal") side.shots += 1;
      }

      const goals: GoalEvent[] = plays
        .filter((p) => p.type_desc === "goal" && p.period_type !== "SO")
        .map((p) => ({
          period: label(p),
          time: p.time_in_period_s,
          teamId: n(p.event_owner_team_id),
          scorer: ref(p.player_1_id, detailNum(p.details, "scoringPlayerTotal")),
          assists: [
            ref(p.player_2_id, detailNum(p.details, "assist1PlayerTotal")),
            ref(p.player_3_id, detailNum(p.details, "assist2PlayerTotal")),
          ].filter((a): a is GamePlayerRef => a !== null),
          strength: strengthOf(p.situation_code, p.event_owner_team_id === home),
          shotType: p.shot_type,
          homeScore: detailNum(p.details, "homeScore"),
          awayScore: detailNum(p.details, "awayScore"),
        }));

      const penalties: PenaltyEvent[] = plays
        .filter((p) => p.type_desc === "penalty")
        .map((p) => ({
          period: label(p),
          time: p.time_in_period_s,
          teamId: p.event_owner_team_id,
          player: ref(p.player_1_id ?? p.player_3_id),
          drawnBy: ref(p.player_2_id),
          infraction: detailStr(p.details, "descKey")?.replace(/-/g, " ") ?? null,
          minutes: detailNum(p.details, "duration"),
        }));

      const shootout: ShootoutAttempt[] = plays
        .filter(
          (p) =>
            p.period_type === "SO" &&
            ["goal", "shot-on-goal", "missed-shot", "failed-shot-attempt"].includes(p.type_desc),
        )
        .map((p) => ({
          teamId: p.event_owner_team_id,
          shooter: ref(p.player_1_id ?? detailNum(p.details, "shootingPlayerId")),
          scored: p.type_desc === "goal",
        }));

      const shots: ShotPoint[] = [];
      for (const p of plays) {
        if (p.period_type === "SO" || p.x === null || p.y === null) continue;
        const kind =
          p.type_desc === "goal"
            ? "goal"
            : p.type_desc === "shot-on-goal"
              ? "shot"
              : p.type_desc === "missed-shot"
                ? "miss"
                : null;
        if (kind === null || (p.event_owner_team_id !== home && p.event_owner_team_id !== away))
          continue;
        // Home shoots right, away left: mirror through centre ice when needed.
        const flip = p.event_owner_team_id === home ? p.x < 0 : p.x > 0;
        shots.push({
          teamId: p.event_owner_team_id,
          x: flip ? -p.x : p.x,
          y: flip ? -p.y : p.y,
          kind,
          period: label(p),
          time: p.time_in_period_s,
          shooter: p.player_1_id === null ? null : (names.get(p.player_1_id) ?? null),
        });
      }

      const shiftsOf = new Map(shiftRows.map((s) => [s.player_id, s.shifts]));
      const toSkater = (s: (typeof skaterRows)[number]): GameSkater => ({
        playerId: s.player_id,
        name: s.name ?? `#${String(s.player_id)}`,
        position: s.position,
        goals: n(s.goals),
        assists: n(s.assists),
        points: n(s.points),
        plusMinus: n(s.plus_minus),
        pim: n(s.pim),
        shots: n(s.shots),
        hits: s.hits,
        blocks: s.blocks,
        faceoffPct: s.faceoff_win_pct,
        toi: s.toi_seconds,
        shifts: shiftsOf.get(s.player_id) ?? null,
      });
      const toGoalie = (s: (typeof goalieRows)[number]): GameGoalie => ({
        playerId: s.player_id,
        name: s.name ?? `#${String(s.player_id)}`,
        starter: s.starter,
        decision: s.decision,
        shotsAgainst: n(s.shots_against),
        saves: n(s.saves),
        goalsAgainst: n(s.goals_against),
        svPct: svPct(n(s.saves), n(s.shots_against)),
        toi: s.toi_seconds,
      });

      // Team comparison: box score sums, and play-by-play counts where the box has none.
      const box = (team: number, f: (s: (typeof skaterRows)[number]) => number | null) =>
        skaterRows.length === 0
          ? null
          : sumOrNull(skaterRows.filter((s) => s.team_id === team).map(f));
      const count = (team: number, type: string) =>
        plays.length === 0
          ? null
          : plays.filter(
              (p) =>
                p.type_desc === type && p.event_owner_team_id === team && p.period_type !== "SO",
            ).length;
      const faceoffs = (team: number) => {
        const all = count(home, "faceoff");
        const other = count(away, "faceoff");
        if (all === null || other === null || all + other === 0) return null;
        return (team === home ? all : other) / (all + other);
      };
      const shotsFor = (team: number) =>
        box(team, (s) => s.shots) ??
        (plays.length === 0 ? null : n(count(team, "shot-on-goal")) + n(count(team, "goal")));
      const teamStats: TeamStatLine[] = (
        [
          { label: "Shots on goal", home: shotsFor(home), away: shotsFor(away) },
          {
            label: "Faceoffs won",
            home: faceoffs(home),
            away: faceoffs(away),
            format: "pct" as const,
          },
          {
            label: "Power-play goals",
            home: box(home, (s) => s.pp_goals),
            away: box(away, (s) => s.pp_goals),
          },
          {
            label: "Penalty minutes",
            home: box(home, (s) => s.pim),
            away: box(away, (s) => s.pim),
          },
          { label: "Hits", home: box(home, (s) => s.hits), away: box(away, (s) => s.hits) },
          {
            label: "Blocked shots",
            home: box(home, (s) => s.blocks),
            away: box(away, (s) => s.blocks),
          },
          { label: "Giveaways", home: count(home, "giveaway"), away: count(away, "giveaway") },
          { label: "Takeaways", home: count(home, "takeaway"), away: count(away, "takeaway") },
        ] satisfies TeamStatLine[]
      ).filter((s) => s.home !== null && s.away !== null);

      const body: GameDetail = {
        gameId: g.game_id,
        seasonId: g.season_id,
        label: seasonLabel(g.season_id),
        gameType: g.game_type,
        date: g.date,
        startTimeUtc: iso(g.start_time_utc),
        state: g.game_state,
        lastPeriodType: g.last_period_type,
        venue: g.venue,
        specialEvent: g.special_event,
        ...sides(g),
        loaded: {
          boxscore: skaterRows.length > 0 || goalieRows.length > 0,
          plays: plays.length > 0,
          shifts: shiftRows.length > 0,
        },
        periods,
        teamStats,
        goals,
        penalties,
        shootout,
        shots,
        skaters: {
          home: skaterRows.filter((s) => s.team_id === home).map(toSkater),
          away: skaterRows.filter((s) => s.team_id === away).map(toSkater),
        },
        goalies: {
          home: goalieRows.filter((s) => s.team_id === home).map(toGoalie),
          away: goalieRows.filter((s) => s.team_id === away).map(toGoalie),
        },
      };
      return c.json(body);
    });
}
