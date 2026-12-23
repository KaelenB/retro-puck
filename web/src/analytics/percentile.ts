import type { Metric, PeerGroup, Standing, Standings } from "@retro-puck/api/analytics-views";
import { leaderValue } from "../stats/Leaders";
import { ordinal } from "../stats/format";

/** Five colour steps of the percentile scale (--rp-pct-N): 1-19, 20-39, 40-59, 60-79, 80-99. */
export function band(pct: number): 0 | 1 | 2 | 3 | 4 {
  if (pct < 20) return 0;
  if (pct < 40) return 1;
  if (pct < 60) return 2;
  if (pct < 80) return 3;
  return 4;
}

/** Class for a coloured cell or bar; context metrics stay neutral. */
export function bandClass(metric: Metric, s: Standing | undefined): string {
  if (s?.pct == null) return "pct-none";
  return metric.neutral === true ? "pct-context" : `pct-${String(band(s.pct))}`;
}

export const PEERS: Record<PeerGroup, string> = {
  F: "forwards",
  D: "defensemen",
  G: "goalies",
};

/** "1.24, 12th of 380 forwards" or "1.24, not enough ice time to rank". */
export function standingText(metric: Metric, s: Standing, peers: string): string {
  const value = leaderValue(metric.format, s.value);
  if (s.rank === null || s.of === null) return `${value}, too small a sample to rank`;
  return `${value}, ${ordinal(s.rank)} of ${String(s.of)} ${peers}`;
}

/** The clearest strengths and weaknesses: up to `n` metrics in the top and bottom quarter. */
export function extremes(
  metrics: readonly Metric[],
  standings: Standings,
  n = 3,
): { best: Metric[]; worst: Metric[] } {
  const ranked = metrics
    .filter((m) => m.neutral !== true)
    .map((m) => ({ m, pct: standings[m.key]?.pct ?? null }))
    .filter((x): x is { m: Metric; pct: number } => x.pct !== null)
    .sort((a, b) => b.pct - a.pct);
  return {
    best: ranked
      .filter((x) => x.pct >= 75)
      .slice(0, n)
      .map((x) => x.m),
    worst: ranked
      .filter((x) => x.pct <= 25)
      .slice(-n)
      .reverse()
      .map((x) => x.m),
  };
}
