/**
 * Percentiles against a season's peers, pure so they can be tested without a database.
 *
 * Peers are players of the same group (forwards, defensemen, goalies) with at least a quarter of
 * the most workload in that group: ice time in the metric's own situation, so a power-play rate
 * needs power-play minutes. A player below the bar keeps the value but gets no standing.
 */
import type { Metric, Standing, Standings } from "./routes/analytics-views.ts";

/** A row of a mart.*_analytics view. */
export type AnalyticsRecord = Record<string, string | number | null>;

const WORKLOAD_SHARE = 0.25;
/** Fewer peers than this say little about where a player stands. */
const MIN_PEERS = 10;
/**
 * Box-score seasons still being imported have only a few games; the busiest player must have
 * this many before that season's peers mean anything. NST seasons always load whole.
 */
const MIN_BOX_GP: Record<number, number> = { 2: 20, 3: 4 };

export function numberAt(row: AnalyticsRecord, key: string): number | null {
  const v = row[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

const maxOf = (rows: readonly AnalyticsRecord[], key: string): number =>
  rows.reduce((max, r) => Math.max(max, numberAt(r, key) ?? 0), 0);

/** Whether a season's peer rows are complete enough to rank anyone. */
export function rankable(rows: readonly AnalyticsRecord[], gameType: number): boolean {
  return rows.some((r) => r.source !== "nhl") || maxOf(rows, "gp") >= (MIN_BOX_GP[gameType] ?? 20);
}

/**
 * Where a value stands among peers' values (its own included). The percentile is the share of
 * peers it beats, counting ties as half, kept to 1-99 so nobody is better than everyone.
 */
export function standing(
  value: number,
  peers: readonly number[],
  ascending = false,
): Omit<Standing, "value"> {
  let better = 0;
  let equal = 0;
  for (const p of peers) {
    if (p === value) equal++;
    else if (ascending ? p < value : p > value) better++;
  }
  const n = peers.length;
  const worse = n - better - equal;
  const pct = Math.round((100 * (worse + equal / 2)) / n);
  return { pct: Math.min(99, Math.max(1, pct)), rank: better + 1, of: n };
}

/** Ranks rows of one peer group in one season: build once, then ask for any row's standings. */
export function ranker(
  peers: readonly AnalyticsRecord[],
  metrics: readonly Metric[],
  gameType: number,
): (row: AnalyticsRecord) => Standings {
  const ok = rankable(peers, gameType);
  const pools = metrics.map((metric) => {
    const by = metric.min;
    const need = by === undefined ? 0 : WORKLOAD_SHARE * maxOf(peers, by);
    const qualifies = (r: AnalyticsRecord) =>
      ok && (by === undefined || (numberAt(r, by) ?? -1) >= need);
    const values = peers
      .filter(qualifies)
      .map((r) => numberAt(r, metric.key))
      .filter((v): v is number => v !== null);
    return { metric, qualifies, values };
  });
  return (row) => {
    const out: Standings = {};
    for (const { metric, qualifies, values } of pools) {
      const value = numberAt(row, metric.key);
      if (value === null) continue;
      out[metric.key] =
        qualifies(row) && values.length >= MIN_PEERS
          ? { value, ...standing(value, values, metric.ascending) }
          : { value, pct: null, rank: null, of: null };
    }
    return out;
  };
}
