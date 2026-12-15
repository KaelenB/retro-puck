import { describe, expect, test } from "vitest";
import { defaultMinGp, rank, ratio, roundTo, withData } from "./leaders.ts";
import { LEADER_CATEGORIES, type LeaderCategory, type LeaderLine } from "./routes/leader-views.ts";

const line = (id: number, name: string, gp: number, values: LeaderLine["values"]): LeaderLine => ({
  id,
  name,
  teams: "AAA",
  seasonId: null,
  position: "C",
  gp,
  values,
});

const cat = (key: string): LeaderCategory => {
  const c = LEADER_CATEGORIES.skaters.find((x) => x.key === key);
  if (c === undefined) throw new Error(key);
  return c;
};

describe("leaderboard ranking", () => {
  test("rounds to the shown precision so equal-looking values tie", () => {
    expect(roundTo(0.91549, "rate")).toBe(0.915);
    expect(roundTo(52.349, "pct")).toBe(52.3);
    expect(roundTo(1.23456, "perGame")).toBe(1.23);
    expect(roundTo(Number.NaN, "pct")).toBeNull();
    expect(roundTo(null, "count")).toBeNull();
    expect(ratio(3, 0)).toBeNull();
    expect(ratio(null, 2)).toBeNull();
  });

  test("shares ranks on ties and breaks them by fewer games", () => {
    const lines = [
      line(1, "Avery", 80, { goals: 40 }),
      line(2, "Blake", 70, { goals: 40 }),
      line(3, "Casey", 82, { goals: 30 }),
      line(4, "Drew", 82, { goals: null }),
    ];
    const { total, rows } = rank(lines, cat("goals"), 1);
    expect(total).toBe(3);
    expect(rows.map((r) => [r.rank, r.line.name])).toEqual([
      [1, "Blake"],
      [1, "Avery"],
      [3, "Casey"],
    ]);
  });

  test("rates need the minimum games, ascending categories sort low first", () => {
    const lines = [
      line(1, "Avery", 80, { pointsPerGame: 1.2 }),
      line(2, "Blake", 5, { pointsPerGame: 2.5 }),
    ];
    expect(defaultMinGp(lines)).toBe(20);
    expect(rank(lines, cat("pointsPerGame"), 20).rows.map((r) => r.line.name)).toEqual(["Avery"]);
    const gaa = LEADER_CATEGORIES.goalies.find((c) => c.key === "gaa");
    if (gaa === undefined) throw new Error("gaa");
    const goalies = [line(1, "Avery", 30, { gaa: 2.9 }), line(2, "Blake", 30, { gaa: 2.1 })];
    expect(rank(goalies, gaa, 1).rows.map((r) => r.line.name)).toEqual(["Blake", "Avery"]);
  });

  test("faceoff % also needs a quarter of the most faceoffs taken", () => {
    const lines = [
      line(1, "Avery", 80, { faceoffPct: 55, faceoffs: 1600 }),
      line(2, "Blake", 80, { faceoffPct: 100, faceoffs: 3 }),
    ];
    expect(rank(lines, cat("faceoffPct"), 1).rows.map((r) => r.line.name)).toEqual(["Avery"]);
  });

  test("limit cuts rows but total counts every qualifier", () => {
    const lines = [1, 2, 3, 4].map((i) => line(i, `P${String(i)}`, 10, { points: i }));
    const { total, rows } = rank(lines, cat("points"), 1, 2);
    expect(total).toBe(4);
    expect(rows.map((r) => r.line.id)).toEqual([4, 3]);
  });

  test("keeps only categories that have data", () => {
    const keys = withData(
      [line(1, "Avery", 1, { goals: 1, ixg: null })],
      LEADER_CATEGORIES.skaters,
    );
    expect(keys.map((c) => c.key)).toEqual(["goals"]);
  });

  test("every category key is unique within its scope", () => {
    for (const cats of Object.values(LEADER_CATEGORIES)) {
      expect(new Set(cats.map((c) => c.key)).size).toBe(cats.length);
    }
  });
});
