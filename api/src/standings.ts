/**
 * Standings from final regular-season games, ranked with the NHL's tie-breaking procedure
 * (https://www.nhl.com/info/standings-info/tie-breaking-procedure), and the playoff picture in
 * the division / wild-card format used since 2013-14. Pure functions; the route loads the rows.
 */
import type {
  Clinch,
  PlayoffConference,
  PlayoffSeed,
  Ranked,
  StandingsGroup,
  StandingsTeam,
  TiebreakKey,
  WinLoss,
} from "./routes/views.ts";

export interface GameRow {
  gameId: number;
  /** Local game date, YYYY-MM-DD. */
  date: string;
  homeId: number;
  awayId: number;
  homeScore: number;
  awayScore: number;
  /** REG, OT or SO; null on some old games (treated as regulation). */
  lastPeriod: string | null;
}

export interface TeamInfo {
  teamId: number;
  name: string;
  abbrev: string | null;
  conference: string | null;
  division: string | null;
}

/** First season with a point for an overtime (later also shootout) loss. */
export const OT_LOSS_POINT_FROM = 19992000;
/** First season of the division / wild-card playoff format. */
export const WILD_CARD_FROM = 20132014;
/** Seasons since then that seeded their playoffs another way (pandemic formats). */
export const OTHER_FORMAT = new Set([20192020, 20202021]);

type Result = "W" | "L" | "OTL" | "T";

interface Tally extends StandingsTeam {
  results: Result[];
}

function winLoss(): WinLoss {
  return { wins: 0, losses: 0, otLosses: 0, ties: 0 };
}

function add(r: WinLoss, result: Result): void {
  if (result === "W") r.wins += 1;
  else if (result === "L") r.losses += 1;
  else if (result === "OTL") r.otLosses += 1;
  else r.ties += 1;
}

function resultFor(gf: number, ga: number, lastPeriod: string | null, otPoint: boolean): Result {
  if (gf > ga) return "W";
  if (gf === ga) return "T";
  return otPoint && (lastPeriod === "OT" || lastPeriod === "SO") ? "OTL" : "L";
}

function pointsFor(result: Result): number {
  return result === "W" ? 2 : result === "L" ? 0 : 1;
}

function streakOf(results: Result[]): string | null {
  const last = results.at(-1);
  if (last === undefined) return null;
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
  return `${last === "OTL" ? "OT" : last}${String(n)}`;
}

/** Season totals per team. Games must be in the order they were played. */
export function tally(
  seasonId: number,
  teams: TeamInfo[],
  games: GameRow[],
  gamesPerTeam: number | null,
): StandingsTeam[] {
  const otPoint = seasonId >= OT_LOSS_POINT_FROM;
  const byId = new Map<number, Tally>();
  for (const t of teams) {
    byId.set(t.teamId, {
      ...t,
      gp: 0,
      wins: 0,
      losses: 0,
      otLosses: 0,
      ties: 0,
      points: 0,
      pointsPct: null,
      rw: 0,
      row: 0,
      shootoutWins: 0,
      shootoutLosses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      home: winLoss(),
      away: winLoss(),
      lastTen: winLoss(),
      streak: null,
      remaining: null,
      pace: null,
      clinch: null,
      results: [],
    });
  }
  for (const g of games) {
    const sides: [number, number, number, boolean][] = [
      [g.homeId, g.homeScore, g.awayScore, true],
      [g.awayId, g.awayScore, g.homeScore, false],
    ];
    for (const [id, gf, ga, home] of sides) {
      const t = byId.get(id);
      if (t === undefined) continue;
      const r = resultFor(gf, ga, g.lastPeriod, otPoint);
      t.gp += 1;
      t.goalsFor += gf;
      t.goalsAgainst += ga;
      t.points += pointsFor(r);
      add(t, r);
      add(home ? t.home : t.away, r);
      t.results.push(r);
      if (r === "W" && g.lastPeriod !== "OT" && g.lastPeriod !== "SO") t.rw += 1;
      if (r === "W" && g.lastPeriod !== "SO") t.row += 1;
      if (g.lastPeriod === "SO") {
        if (r === "W") t.shootoutWins += 1;
        else t.shootoutLosses += 1;
      }
    }
  }
  return [...byId.values()].map(({ results, ...t }) => {
    for (const r of results.slice(-10)) add(t.lastTen, r);
    const remaining = gamesPerTeam === null ? null : Math.max(0, gamesPerTeam - t.gp);
    return {
      ...t,
      pointsPct: t.gp > 0 ? Math.round((1000 * t.points) / (2 * t.gp)) / 1000 : null,
      streak: streakOf(results),
      remaining,
      pace: gamesPerTeam !== null && t.gp > 0 ? Math.round((t.points / t.gp) * gamesPerTeam) : null,
    };
  });
}

/**
 * Points percentage in games among `group`, leaving out each pair's "odd" game: when two
 * clubs did not play the same number of home games against each other, the first game in the
 * city that had the extra game does not count.
 */
export function headToHead(
  group: number[],
  games: GameRow[],
  otPoint: boolean,
): Map<number, number> {
  const members = new Set(group);
  const pairs = new Map<string, GameRow[]>();
  for (const g of games) {
    if (!members.has(g.homeId) || !members.has(g.awayId)) continue;
    const key = [g.homeId, g.awayId].sort((a, b) => a - b).join("-");
    const list = pairs.get(key) ?? [];
    list.push(g);
    pairs.set(key, list);
  }
  const earned = new Map<number, { points: number; games: number }>();
  for (const id of group) earned.set(id, { points: 0, games: 0 });
  for (const list of pairs.values()) {
    const first = list[0];
    if (first === undefined) continue;
    const homeOf = (id: number) => list.filter((g) => g.homeId === id);
    const [a, b] = [homeOf(first.homeId), homeOf(first.awayId)];
    const extra = a.length > b.length ? a : b.length > a.length ? b : [];
    const odd = extra[0];
    for (const g of list) {
      if (g === odd) continue;
      for (const [id, gf, ga] of [
        [g.homeId, g.homeScore, g.awayScore],
        [g.awayId, g.awayScore, g.homeScore],
      ] as const) {
        const e = earned.get(id);
        if (e === undefined) continue;
        e.points += pointsFor(resultFor(gf, ga, g.lastPeriod, otPoint));
        e.games += 1;
      }
    }
  }
  return new Map(
    [...earned].map(([id, e]) => [id, e.games > 0 ? e.points / (2 * e.games) : 0] as const),
  );
}

interface Criterion {
  key: TiebreakKey;
  /** Higher ranks first. */
  values: (group: StandingsTeam[]) => Map<number, number>;
}

/**
 * Rank teams with the NHL procedure: points, then fewer games played, regulation wins,
 * regulation plus overtime wins, wins, head-to-head points (odd games left out), goal
 * differential and goals for. Whenever a step splits a tie, each still-tied subgroup starts the
 * procedure over, so head-to-head is always among the clubs still tied. Clubs tied on every
 * step are listed by name.
 */
export function rank(group: StandingsTeam[], games: GameRow[], otPoint: boolean): Ranked[] {
  const each =
    (f: (t: StandingsTeam) => number) =>
    (g: StandingsTeam[]): Map<number, number> =>
      new Map(g.map((t) => [t.teamId, f(t)]));
  const criteria: Criterion[] = [
    { key: "points", values: each((t) => t.points) },
    { key: "gp", values: each((t) => -t.gp) },
    { key: "rw", values: each((t) => t.rw) },
    { key: "row", values: each((t) => t.row) },
    { key: "wins", values: each((t) => t.wins) },
    {
      key: "h2h",
      values: (g) =>
        headToHead(
          g.map((t) => t.teamId),
          games,
          otPoint,
        ),
    },
    { key: "diff", values: each((t) => t.goalsFor - t.goalsAgainst) },
    { key: "gf", values: each((t) => t.goalsFor) },
  ];

  function order(teams: StandingsTeam[]): Ranked[] {
    const first = teams[0];
    if (teams.length === 1 && first !== undefined) return [{ teamId: first.teamId, by: null }];
    for (const c of criteria) {
      const v = c.values(teams);
      const value = (t: StandingsTeam) => v.get(t.teamId) ?? 0;
      const levels = [...new Set(teams.map(value))].sort((a, b) => b - a);
      if (levels.length < 2) continue;
      return levels.flatMap((level, i) => {
        const ranked = order(teams.filter((t) => value(t) === level));
        const top = ranked[0];
        if (i > 0 && top !== undefined) ranked[0] = { ...top, by: c.key };
        return ranked;
      });
    }
    return [...teams]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((t, i) => ({ teamId: t.teamId, by: i === 0 ? null : ("name" as const) }));
  }

  return group.length === 0 ? [] : order(group);
}

function distinct(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => v !== null))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export interface Picture {
  league: Ranked[];
  conferences: (StandingsGroup & { divisions: StandingsGroup[] })[];
  divisions: StandingsGroup[];
  wildCard: { name: string; divisions: StandingsGroup[]; race: Ranked[] }[] | null;
  playoffs: PlayoffConference[] | null;
}

const DIVISION_SPOTS = 3;
const WILD_CARDS = 2;

/** All the orderings the standings page shows. */
export function picture(seasonId: number, teams: StandingsTeam[], games: GameRow[]): Picture {
  const otPoint = seasonId >= OT_LOSS_POINT_FROM;
  const byId = new Map(teams.map((t) => [t.teamId, t]));
  const ranked = (members: StandingsTeam[]) => rank(members, games, otPoint);
  const teamsOf = (rows: Ranked[]) =>
    rows.map((r) => byId.get(r.teamId)).filter((t): t is StandingsTeam => t !== undefined);

  const league = ranked(teams);
  const divisionGroup = (name: string): StandingsGroup => ({
    name,
    rows: ranked(teams.filter((t) => t.division === name)),
  });
  // Conferences and divisions by name, as the league lists them (Eastern: Atlantic, ...).
  const conferences = distinct(teams.map((t) => t.conference)).map((name) => {
    const members = teams.filter((t) => t.conference === name);
    return {
      name,
      rows: ranked(members),
      divisions: distinct(members.map((t) => t.division)).map(divisionGroup),
    };
  });
  const divisions = [
    ...conferences.flatMap((c) => c.divisions),
    ...distinct(teams.filter((t) => t.conference === null).map((t) => t.division)).map(
      divisionGroup,
    ),
  ];

  const fits =
    conferences.length === 2 &&
    conferences.every(
      (c) => c.divisions.length === 2 && c.divisions.every((d) => d.rows.length > DIVISION_SPOTS),
    ) &&
    teams.every((t) => t.conference !== null && t.division !== null);
  if (!fits) return { league, conferences, divisions, wildCard: null, playoffs: null };

  const wildCard = conferences.map((c) => {
    const leaders = c.divisions.map((d) => ({
      name: d.name,
      rows: d.rows.slice(0, DIVISION_SPOTS),
    }));
    const placed = new Set(leaders.flatMap((d) => d.rows.map((r) => r.teamId)));
    const rest = teamsOf(c.rows).filter((t) => !placed.has(t.teamId));
    return { name: c.name, divisions: leaders, race: ranked(rest) };
  });

  const playoffs = wildCard.map((c): PlayoffConference => {
    const seed = (teamId: number | undefined, label: string): PlayoffSeed => ({
      teamId: teamId ?? -1,
      seed: label,
    });
    const [d1, d2] = c.divisions;
    // Seeds carry the division's initial, or as many letters as tell the two apart.
    const names = [d1?.name ?? "", d2?.name ?? ""];
    let k = 1;
    while (
      k < Math.max(...names.map((x) => x.length)) &&
      names[0]?.slice(0, k) === names[1]?.slice(0, k)
    )
      k++;
    const letter = (d: StandingsGroup | undefined) => (d?.name ?? "?").slice(0, k).toUpperCase();
    // The division winner with the better record meets the second wild card.
    const winners = teamsOf([d1?.rows[0], d2?.rows[0]].filter((r): r is Ranked => r !== undefined));
    const best = ranked(winners)[0]?.teamId;
    const [top, other] = d1?.rows[0]?.teamId === best ? [d1, d2] : [d2, d1];
    const wc = c.race.slice(0, WILD_CARDS);
    const lastIn = byId.get(wc.at(-1)?.teamId ?? -1)?.points ?? 0;
    return {
      name: c.name,
      series: [
        { high: seed(top?.rows[0]?.teamId, `${letter(top)}1`), low: seed(wc[1]?.teamId, "WC2") },
        {
          high: seed(top?.rows[1]?.teamId, `${letter(top)}2`),
          low: seed(top?.rows[2]?.teamId, `${letter(top)}3`),
        },
        {
          high: seed(other?.rows[0]?.teamId, `${letter(other)}1`),
          low: seed(wc[0]?.teamId, "WC1"),
        },
        {
          high: seed(other?.rows[1]?.teamId, `${letter(other)}2`),
          low: seed(other?.rows[2]?.teamId, `${letter(other)}3`),
        },
      ],
      outside: c.race.slice(WILD_CARDS, WILD_CARDS + 3).map((r) => ({
        teamId: r.teamId,
        pointsBack: lastIn - (byId.get(r.teamId)?.points ?? 0),
      })),
    };
  });
  return { league, conferences, divisions, wildCard, playoffs };
}

/**
 * Clinch and elimination marks from points alone, so they can show a little later than the
 * NHL's own (which also count tiebreakers): a team "can pass" another when its most possible
 * points exceed the other's points today, and "is past" it when its points today exceed the
 * other's most possible points. Once every schedule is complete the marks follow the final
 * standings. Needs games per team; returns no marks without it.
 */
export function clinches(teams: StandingsTeam[], p: Picture): Map<number, Clinch> {
  const marks = new Map<number, Clinch>();
  if (p.wildCard === null || p.playoffs === null) return marks;
  if (teams.some((t) => t.remaining === null)) return marks;
  const max = (t: StandingsTeam) => t.points + 2 * (t.remaining ?? 0);
  const complete = teams.every((t) => t.remaining === 0);

  if (complete) {
    const inIds = new Set(
      p.playoffs.flatMap((c) => c.series.flatMap((s) => [s.high.teamId, s.low.teamId])),
    );
    const divisionWinners = new Set(p.divisions.map((d) => d.rows[0]?.teamId));
    const conferenceWinners = new Set(p.conferences.map((c) => c.rows[0]?.teamId));
    for (const t of teams) {
      if (!inIds.has(t.teamId)) marks.set(t.teamId, "e");
      else if (p.league[0]?.teamId === t.teamId) marks.set(t.teamId, "p");
      else if (conferenceWinners.has(t.teamId)) marks.set(t.teamId, "z");
      else if (divisionWinners.has(t.teamId)) marks.set(t.teamId, "y");
      else marks.set(t.teamId, "x");
    }
    return marks;
  }

  // A team misses only if three division rivals finish ahead of it and so do two wild cards.
  // With `own` rivals and `other` clubs from the other division ahead, the wild cards ahead
  // number (own - 3) + max(0, other - 3).
  const misses = (own: number, other: number) =>
    own >= DIVISION_SPOTS &&
    own - DIVISION_SPOTS + Math.max(0, other - DIVISION_SPOTS) >= WILD_CARDS;
  for (const t of teams) {
    const others = teams.filter((o) => o.teamId !== t.teamId);
    const conf = others.filter((o) => o.conference === t.conference);
    const own = conf.filter((o) => o.division === t.division);
    const other = conf.filter((o) => o.division !== t.division);
    const canPass = (o: StandingsTeam) => max(o) >= t.points;
    const isPast = (o: StandingsTeam) => o.points > max(t);
    let mark: Clinch | null = null;
    if (misses(own.filter(isPast).length, other.filter(isPast).length)) mark = "e";
    else if (!others.some(canPass)) mark = "p";
    else if (!conf.some(canPass)) mark = "z";
    else if (!own.some(canPass)) mark = "y";
    else if (!misses(own.filter(canPass).length, other.filter(canPass).length)) mark = "x";
    if (mark !== null) marks.set(t.teamId, mark);
  }
  return marks;
}
