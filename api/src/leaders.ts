/**
 * Leaderboard ranking, pure so it can be tested without a database: rounding to the shown
 * precision (so equal-looking values tie), qualifying minimums for rates, and shared ranks.
 */
import type {
  LeaderCategory,
  LeaderEntry,
  LeaderFormat,
  LeaderLine,
} from "./routes/leader-views.ts";

const DIGITS: Record<LeaderFormat, number> = {
  count: 0,
  signed: 0,
  signed1: 1,
  signed2: 2,
  rate: 3,
  pct: 1,
  perGame: 2,
  dec1: 1,
  dec3: 3,
  toi: 0,
};

/** A value at the precision it is shown with; null for missing or non-finite values. */
export function roundTo(v: number | null | undefined, format: LeaderFormat): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  const f = 10 ** DIGITS[format];
  return Math.round(v * f) / f;
}

/** Part over whole, or null when the whole is zero or missing. */
export function ratio(part: number | null, whole: number | null): number | null {
  return part === null || whole === null || whole <= 0 ? null : part / whole;
}

/**
 * Games needed to qualify for a rate: a quarter of the most games anyone in the scope played
 * (so about 20 of 82 in a full season, and still sensible mid-season), at least 1.
 */
export function defaultMinGp(lines: readonly LeaderLine[]): number {
  let max = 0;
  for (const l of lines) max = Math.max(max, l.gp);
  return Math.max(1, Math.ceil(max / 4));
}

function basisMin(lines: readonly LeaderLine[], key: string): number {
  let max = 0;
  for (const l of lines) max = Math.max(max, l.values[key] ?? 0);
  return Math.max(1, Math.ceil(max / 4));
}

/**
 * Lines that qualify for a category, best first, with competition ranks (1, 2, 2, 4). Ties on
 * the value go to fewer games played, then name, but keep the same rank.
 */
export function rank(
  lines: readonly LeaderLine[],
  cat: LeaderCategory,
  minGp: number,
  limit = Infinity,
): { total: number; rows: LeaderEntry[] } {
  const basis = cat.basis === undefined ? 0 : basisMin(lines, cat.basis);
  const dir = cat.ascending === true ? 1 : -1;
  const value = (l: LeaderLine) => l.values[cat.key] ?? null;
  const eligible = lines.filter((l) => {
    if (value(l) === null) return false;
    if (cat.qualified === true && l.gp < minGp) return false;
    if (cat.basis !== undefined && (l.values[cat.basis] ?? 0) < basis) return false;
    return true;
  });
  eligible.sort(
    (a, b) =>
      dir * ((value(a) ?? 0) - (value(b) ?? 0)) ||
      a.gp - b.gp ||
      a.name.localeCompare(b.name) ||
      (a.seasonId ?? 0) - (b.seasonId ?? 0),
  );
  const rows: LeaderEntry[] = [];
  let r = 0;
  for (const [i, line] of eligible.entries()) {
    if (i >= limit) break;
    const prev = eligible[i - 1];
    if (prev === undefined || value(prev) !== value(line)) r = i + 1;
    rows.push({ rank: r, line });
  }
  return { total: eligible.length, rows };
}

/** The categories that have a value on at least one line, in catalog order. */
export function withData(
  lines: readonly LeaderLine[],
  cats: readonly LeaderCategory[],
): LeaderCategory[] {
  return cats.filter((c) => lines.some((l) => (l.values[c.key] ?? null) !== null));
}
