/** "21:43" from seconds. */
export function toi(seconds: number | null): string {
  if (seconds === null) return "–";
  const s = Math.round(seconds);
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, "0")}`;
}

/** ".915" style save percentage. */
export function svPct(v: number | null): string {
  return v === null ? "–" : v.toFixed(3).replace(/^0/, "");
}

export function num(v: number | null, digits = 0): string {
  return v === null ? "–" : v.toFixed(digits);
}

export function plusMinus(v: number): string {
  return v > 0 ? `+${String(v)}` : String(v);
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
  return gp > 0 ? (total / gp).toFixed(digits) : "–";
}

/** "12.5" style percentage of a part over a whole; "–" when the whole is zero. */
export function pct(part: number, whole: number, digits = 1): string {
  return whole > 0 ? ((100 * part) / whole).toFixed(digits) : "–";
}

/** "1983-84 to 1991-92" (or one label) for the seasons on screen. */
export function seasonSpan(seasonIds: number[]): string | null {
  if (seasonIds.length === 0) return null;
  const first = seasonLabel(Math.min(...seasonIds));
  const last = seasonLabel(Math.max(...seasonIds));
  return first === last ? first : `${first} to ${last}`;
}
