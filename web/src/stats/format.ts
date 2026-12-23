/**
 * Display formats shared by every page. Use these instead of toFixed or toLocaleString in
 * components, so the same kind of number looks the same everywhere:
 *
 * - Missing value: an en dash, "–" ({@link DASH}).
 * - Counts: grouped, "1,234".
 * - Time on ice and game clock: "21:43" (minutes:seconds), also past an hour ("3910:03").
 * - Save % and points %: three decimals without the leading zero, ".915".
 * - Other percentages: one decimal. In a table column whose header ends in "%" the cell has
 *   no sign ("52.3"); a value standing on its own has one ("52.3%").
 * - Per-game rates (points per game, GAA, goals for per game): two decimals, "2.87".
 * - Plus/minus and goal differential: signed, "+3", "-2", "0". Differences between rates keep
 *   their decimals: "+3.4", "-0.12".
 * - Dates: written out, in UTC so a game date never slips a day: "Nov 2", "Nov 2, 2024" or
 *   "Saturday, November 2, 2024".
 */

/** Placeholder for a value we don't have. */
export const DASH = "–";

/** "1,234". */
export function count(v: number | null | undefined): string {
  return v == null ? DASH : Math.round(v).toLocaleString("en-US");
}

/** "21:43" from seconds. */
export function toi(seconds: number | null | undefined): string {
  if (seconds == null) return DASH;
  const s = Math.round(seconds);
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, "0")}`;
}

/** "21:43" from decimal minutes, as Natural Stat Trick reports ice time. */
export function toiMinutes(minutes: number | null | undefined): string {
  return minutes == null ? DASH : toi(minutes * 60);
}

/** ".915" style rate from a 0-1 fraction: save % and points %. */
export function svPct(v: number | null | undefined): string {
  return v == null ? DASH : v.toFixed(3).replace(/^0/, "");
}

/** Fixed decimals, "2.87"; counts should use {@link count}. */
export function num(v: number | null | undefined, digits = 0): string {
  return v == null ? DASH : v.toFixed(digits);
}

/** "52.3" from a value already on a 0-100 scale; `sign` adds "%". */
export function percent(
  v: number | null | undefined,
  { digits = 1, sign = false }: { digits?: number; sign?: boolean } = {},
): string {
  if (v == null) return DASH;
  return `${v.toFixed(digits)}${sign ? "%" : ""}`;
}

/** "52.3" from a 0-1 fraction; `sign` adds "%". */
export function fractionPct(
  v: number | null | undefined,
  opts: { digits?: number; sign?: boolean } = {},
): string {
  return percent(v == null ? null : v * 100, opts);
}

/** "+3", "-2", "0". */
export function plusMinus(v: number | null | undefined): string {
  if (v == null) return DASH;
  return v > 0 ? `+${String(v)}` : String(v);
}

/** "+3.4", "-0.12", "0.0": a difference between rates. */
export function signed(v: number | null | undefined, digits: number): string {
  if (v == null) return DASH;
  const t = v.toFixed(digits);
  if (Number(t) === 0) return (0).toFixed(digits);
  return v > 0 ? `+${t}` : t;
}

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${String(n)}${suffix}`;
}

export type DateStyle = "short" | "medium" | "long";

const DATE_FORMATS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { month: "short", day: "numeric" },
  medium: { month: "short", day: "numeric", year: "numeric" },
  long: { weekday: "long", month: "long", day: "numeric", year: "numeric" },
};

/** "Nov 2", "Nov 2, 2024" or "Saturday, November 2, 2024" from "2024-11-02". */
export function dateLabel(iso: string, style: DateStyle = "medium"): string {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    ...DATE_FORMATS[style],
    timeZone: "UTC",
  });
}

/** "20242025" label for a season id, e.g. "2024-25". */
export function seasonLabel(seasonId: number): string {
  const start = Math.floor(seasonId / 10000);
  return `${String(start)}-${String(seasonId % 100).padStart(2, "0")}`;
}

export type GameType = "regular" | "playoffs";

export function gameTypeOf(query: URLSearchParams): GameType {
  return query.get("type") === "playoffs" ? "playoffs" : "regular";
}

/** Query string for API calls: regular season is the default and is left out. */
export function typeQuery(type: GameType): string {
  return type === "playoffs" ? "?type=playoffs" : "";
}

/** Whole years between an ISO birth date ("1997-01-13") and today. */
export function age(birthDate: string, today: Date = new Date()): number {
  const [y = 0, m = 1, d = 1] = birthDate.split("-").map(Number);
  const before = today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  return today.getFullYear() - y - (before ? 1 : 0);
}

/** `6'1"` from centimetres. */
export function feetInches(cm: number): string {
  const inches = Math.round(cm / 2.54);
  return `${String(Math.floor(inches / 12))}'${String(inches % 12)}"`;
}

export function pounds(kg: number): number {
  return Math.round(kg * 2.20462);
}

/** "1.23" style per-game rate; "–" with no games. */
export function perGame(total: number, gp: number, digits = 2): string {
  return gp > 0 ? (total / gp).toFixed(digits) : DASH;
}

/** "12.5" style percentage of a part over a whole; "–" when the whole is zero. */
export function pct(part: number, whole: number, digits = 1): string {
  return percent(whole > 0 ? (100 * part) / whole : null, { digits });
}

/** "1983-84 to 1991-92" (or one label) for the seasons on screen. */
export function seasonSpan(seasonIds: number[]): string | null {
  if (seasonIds.length === 0) return null;
  const first = seasonLabel(Math.min(...seasonIds));
  const last = seasonLabel(Math.max(...seasonIds));
  return first === last ? first : `${first} to ${last}`;
}
