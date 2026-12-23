import { describe, expect, test } from "vitest";
import { rankable, ranker, standing, type AnalyticsRecord } from "./percentiles.ts";
import { METRIC_GROUPS, metricOf, metricsOf, type Metric } from "./routes/analytics-views.ts";

const must = (scope: "skaters" | "goalies", key: string): Metric => {
  const x = metricOf(scope, key);
  if (x === undefined) throw new Error(key);
  return x;
};
const g60 = must("skaters", "goals_60");
const xga = must("skaters", "xga_60");

/** Twenty forwards, 1.0 to 20.0 goals per 60, all with full ice time. */
const peers: AnalyticsRecord[] = Array.from({ length: 20 }, (_, i) => ({
  player_id: i + 1,
  source: "nst",
  gp: 82,
  toi: 1400,
  toi_5v5: 1000,
  goals_60: i + 1,
  xga_60: i + 1,
}));

describe("standing", () => {
  test("best, worst and middle", () => {
    const v = [1, 2, 3, 4, 5];
    expect(standing(5, v)).toEqual({ pct: 90, rank: 1, of: 5 });
    expect(standing(3, v)).toEqual({ pct: 50, rank: 3, of: 5 });
    expect(standing(1, v)).toEqual({ pct: 10, rank: 5, of: 5 });
  });

  test("lower is better when ascending", () => {
    expect(standing(1, [1, 2, 3, 4, 5], true)).toEqual({ pct: 90, rank: 1, of: 5 });
  });

  test("ties share a rank and sit in the middle of their block", () => {
    expect(standing(0, [0, 0, 0, 0, 1])).toEqual({ pct: 40, rank: 2, of: 5 });
  });

  test("never 0 or 100", () => {
    const many = Array.from({ length: 1000 }, (_, i) => i);
    expect(standing(999, many).pct).toBe(99);
    expect(standing(0, many).pct).toBe(1);
  });
});

describe("ranker", () => {
  test("ranks by the metric's own direction", () => {
    const best = peers.at(-1) ?? {};
    const s = ranker(peers, [g60, xga], 2)(best);
    expect(s.goals_60).toMatchObject({ value: 20, rank: 1, of: 20 });
    expect(s.xga_60).toMatchObject({ value: 20, rank: 20, of: 20 });
  });

  test("a small sample keeps its value but has no standing and is no peer", () => {
    const callUp = { ...peers[0], player_id: 99, toi_5v5: 249, goals_60: 60 };
    const place = ranker([...peers, callUp], [g60], 2);
    expect(place(callUp)).toEqual({ goals_60: { value: 60, pct: null, rank: null, of: null } });
    expect(place(peers.at(-1) ?? {}).goals_60).toMatchObject({ rank: 1, of: 20 });
    // A quarter of the most ice time is enough.
    const regular = { ...callUp, toi_5v5: 250 };
    expect(ranker([...peers, regular], [g60], 2)(regular).goals_60?.rank).toBe(1);
  });

  test("missing and non-finite values are left out", () => {
    const place = ranker(peers, [g60], 2);
    expect(place({ gp: 82, toi_5v5: 1000, goals_60: null })).toEqual({});
    expect(place({ gp: 82, toi_5v5: 1000, goals_60: Infinity })).toEqual({});
  });

  test("too few peers give no standing", () => {
    const few = peers.slice(0, 9);
    expect(ranker(few, [g60], 2)(few[0] ?? {}).goals_60?.pct).toBeNull();
  });

  test("a box-score season with a handful of games is not ranked", () => {
    const box = (gp: number) => peers.map((r) => ({ ...r, source: "nhl", gp }));
    expect(rankable(box(3), 2)).toBe(false);
    expect(rankable(box(80), 2)).toBe(true);
    expect(rankable(box(7), 3)).toBe(true);
    expect(rankable(peers, 2)).toBe(true);
  });
});

test("metric keys are unique within a scope", () => {
  for (const scope of ["skaters", "goalies", "teams"] as const) {
    const keys = metricsOf(scope).map((x) => x.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(METRIC_GROUPS[scope].every((g) => g.metrics.length > 0)).toBe(true);
  }
});
