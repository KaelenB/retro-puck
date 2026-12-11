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
