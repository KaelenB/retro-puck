import type { CalendarGame, GameResult, PlayerGameLine } from "@retro-puck/api/game-views";

/** "2024-12" from "2024-12-03". */
export const monthOf = (date: string): string => date.slice(0, 7);

/** Today in the browser's time zone, YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  const p = (v: number) => String(v).padStart(2, "0");
  return `${String(now.getFullYear())}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Every month from the first game's to the last game's, in order. */
export function seasonMonths(games: CalendarGame[]): string[] {
  const first = games[0]?.date;
  const last = games.at(-1)?.date;
  if (first === undefined || last === undefined) return [];
  const months: string[] = [];
  let [y, m] = monthOf(first).split("-").map(Number) as [number, number];
  const end = monthOf(last);
  for (;;) {
    const key = `${String(y)}-${String(m).padStart(2, "0")}`;
    months.push(key);
    if (key >= end) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

/** The month to open: the asked one if the season has it, else this month while the season
 * runs, else the latest month with a finished game, else the first month. */
export function pickMonth(
  months: string[],
  games: CalendarGame[],
  asked: string | null,
  today: string,
): string | null {
  if (asked !== null && months.includes(asked)) return asked;
  const now = monthOf(today);
  if (months.includes(now)) return now;
  const played = games.filter((g) => g.result !== null).at(-1);
  if (played !== undefined && monthOf(played.date) < now) return monthOf(played.date);
  return months[0] ?? null;
}

/** Weeks (Sunday first) of a "YYYY-MM" month; days outside the month are null. */
export function monthWeeks(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from<null>({ length: first.getUTCDay() }).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "December 2024". */
export function monthTitle(month: string, style: "long" | "short" = "long"): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, {
    month: style,
    year: style === "long" ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

/** "W-L-OTL" (with ties when there are any) for the finished games. */
export function record(games: CalendarGame[]): string | null {
  const count = (r: GameResult) => games.filter((g) => g.result === r).length;
  if (!games.some((g) => g.result !== null)) return null;
  const parts = [count("W"), count("L"), count("OTL")];
  const ties = count("T");
  if (ties > 0) parts.push(ties);
  return parts.map(String).join("-");
}

/** Opponent and venue marker from the followed team's side: "vs BAY" or "@ BAY". */
export function opponent(g: CalendarGame): { at: "vs" | "@"; abbrev: string; name: string } {
  const home = g.teamId === g.home.teamId;
  const opp = home ? g.away : g.home;
  return {
    at: home ? "vs" : "@",
    abbrev: opp.abbrev ?? opp.name.slice(0, 3).toUpperCase(),
    name: opp.name,
  };
}

/** "3-2" from the followed team's side. */
export function scoreLine(g: CalendarGame): string | null {
  if (g.home.score === null || g.away.score === null) return null;
  const home = g.teamId === g.home.teamId;
  const own = home ? g.home.score : g.away.score;
  const opp = home ? g.away.score : g.home.score;
  return `${String(own)}-${String(opp)}`;
}

/** Short player line for a calendar cell: "2G 1A", "–" without points, ".931" for goalies. */
export function shortLine(line: PlayerGameLine): string {
  if (line.kind === "goalie") {
    if (line.shotsAgainst === 0) return "0 SA";
    return (line.saves / line.shotsAgainst).toFixed(3).replace(/^0/, "");
  }
  const bits = [];
  if (line.goals > 0) bits.push(`${String(line.goals)}G`);
  if (line.assists > 0) bits.push(`${String(line.assists)}A`);
  return bits.length === 0 ? "–" : bits.join(" ");
}

/** Local puck-drop time, "7:00 PM". */
export function startTime(iso: string | null): string | null {
  if (iso === null) return null;
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Month totals for a player: games played and their line. */
export function playerMonth(games: CalendarGame[]): string | null {
  const lines = games.map((g) => g.line).filter((l): l is PlayerGameLine => l != null);
  if (lines.length === 0) return null;
  const gp = `${String(lines.length)} GP`;
  const skaters = lines.filter((l) => l.kind === "skater");
  if (skaters.length === lines.length) {
    const sum = (f: (l: (typeof skaters)[number]) => number) =>
      skaters.reduce((a, l) => a + f(l), 0);
    return `${gp} · ${String(sum((l) => l.goals))} G · ${String(sum((l) => l.assists))} A · ${String(sum((l) => l.points))} P`;
  }
  const goalies = lines.filter((l) => l.kind === "goalie");
  const saves = goalies.reduce((a, l) => a + l.saves, 0);
  const shots = goalies.reduce((a, l) => a + l.shotsAgainst, 0);
  const wins = goalies.filter((l) => l.decision === "W").length;
  const sv = shots > 0 ? ` · ${(saves / shots).toFixed(3).replace(/^0/, "")}` : "";
  return `${gp} · ${String(wins)} W${sv}`;
}
