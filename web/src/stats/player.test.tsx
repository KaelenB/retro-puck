import type { PlayerDetail } from "@retro-puck/api/views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../App";
import { clearApiCache } from "../data";
import { age, feetInches, pct, perGame, pounds, seasonSpan } from "./format";
import { tickStep } from "./SeasonChart";

const base = {
  playerId: 8400001,
  name: "Jonas Brennan",
  position: "C",
  shootsCatches: "L",
  birthDate: "1965-03-14",
  heightCm: 183,
  weightKg: 86,
  gameType: 2,
};

const skater: PlayerDetail = {
  ...base,
  kind: "skater",
  nst: [],
  seasons: [
    {
      seasonId: 19861987,
      label: "1986-87",
      teams: "HCG",
      gp: 80,
      goals: 30,
      assists: 40,
      points: 70,
      adjPoints: 57.3,
      plusMinus: 5,
      pim: 20,
      shots: 200,
      ppGoals: 8,
      toiPerGame: null,
      toi: null,
    },
    {
      seasonId: 19871988,
      label: "1987-88",
      teams: "HCG, NFL",
      gp: 60,
      goals: 40,
      assists: 50,
      points: 90,
      adjPoints: 74.6,
      plusMinus: -3,
      pim: 10,
      shots: 160,
      ppGoals: 12,
      toiPerGame: 1200,
      toi: 72000,
    },
  ],
};

const goalie: PlayerDetail = {
  ...base,
  playerId: 8400002,
  name: "Mikko Kowal",
  position: "G",
  kind: "goalie",
  nst: [],
  seasons: [
    {
      seasonId: 19861987,
      label: "1986-87",
      teams: "PRC",
      gp: 3,
      wins: 1,
      losses: 1,
      otLosses: 0,
      shutouts: 0,
      svPct: 0.92,
      gaa: 2.0,
      saves: 46,
      shotsAgainst: 50,
      goalsAgainst: 4,
      toi: 7200,
    },
    {
      seasonId: 19871988,
      label: "1987-88",
      teams: "PRC",
      gp: 1,
      wins: 1,
      losses: 0,
      otLosses: 0,
      shutouts: 1,
      svPct: 1,
      gaa: 0,
      saves: 30,
      shotsAgainst: 30,
      goalsAgainst: 0,
      toi: 3600,
    },
  ],
};

beforeEach(() => {
  localStorage.setItem("retropuck.adminKey", "k");
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      // The schedule panel (games calendar) is tested in games/games.test.tsx.
      if (url.startsWith("/api/games/")) return new Promise<Response>(() => undefined);
      // The percentile panels are tested in analytics/analytics.test.tsx.
      if (url.includes("/percentiles")) return new Promise<Response>(() => undefined);
      const body = url.startsWith("/api/players/8400001")
        ? skater
        : url.startsWith("/api/players/8400002")
          ? goalie
          : { ...skater, seasons: [] };
      return Promise.resolve(new Response(JSON.stringify(body)));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  clearApiCache();
  window.location.hash = "";
});

test("format helpers", () => {
  expect(age("1965-03-14", new Date(2026, 2, 13))).toBe(60);
  expect(age("1965-03-14", new Date(2026, 2, 14))).toBe(61);
  expect(feetInches(183)).toBe(`6'0"`);
  expect(pounds(86)).toBe(190);
  expect(perGame(90, 60)).toBe("1.50");
  expect(perGame(1, 0)).toBe("–");
  expect(pct(40, 160)).toBe("25.0");
  expect(seasonSpan([19871988, 19861987])).toBe("1986-87 to 1987-88");
  expect(seasonSpan([19871988])).toBe("1987-88");
  expect(seasonSpan([])).toBeNull();
  expect([tickStep(0), tickStep(9), tickStep(142), tickStep(40)]).toEqual([1, 5, 50, 20]);
});

test("skater page shows career line, totals row, career highs and the chart", async () => {
  window.location.hash = "#/players/8400001";
  render(<App />);
  expect(await screen.findByRole("heading", { name: "Jonas Brennan" })).toBeInTheDocument();
  expect(screen.getByText("HCG · 1986-87 to 1987-88 · 2 seasons")).toBeInTheDocument();
  expect(screen.getByText(`6'0" · 183 cm`)).toBeInTheDocument();

  const tiles = within(screen.getByLabelText("Career totals"));
  expect(tiles.getByText("1.14")).toBeInTheDocument(); // 160 points in 140 games

  const career = screen.getByRole("rowheader", { name: "Career" }).closest("tr");
  expect(career).not.toBeNull();
  const cells = within(career as HTMLElement)
    .getAllByRole("cell")
    .map((c) => c.textContent);
  // Team, GP, G, A, P, P/GP, ADJ P, +/-, PIM, PPG, S, S%, TOI/GP (only the timed season counts).
  expect(cells).toEqual([
    "HCG, NFL",
    "140",
    "70",
    "90",
    "160",
    "1.14",
    "132",
    "+2",
    "30",
    "20",
    "360",
    "19.4",
    "20:00",
  ]);

  const highs = screen.getAllByTitle("Career high").map((c) => c.textContent);
  expect(highs).toEqual(expect.arrayContaining(["80", "40", "50", "90", "1.50", "+5", "200"]));

  expect(screen.getByText(/1987-88: 90 points/)).toBeInTheDocument();
  fireEvent.focus(screen.getByRole("button", { name: /^1986-87: 70 points/ }));
  expect(screen.getByText("1986-87: 70 points (30 G, 40 A) in 80 games")).toBeInTheDocument();
});

test("goalie career save % and GAA come from the raw counts", async () => {
  window.location.hash = "#/players/8400002";
  render(<App />);
  await screen.findByRole("heading", { name: "Mikko Kowal" });
  const tiles = within(screen.getByLabelText("Career totals"));
  expect(tiles.getByText(".950")).toBeInTheDocument(); // 76 saves on 80 shots
  expect(tiles.getByText("1.33")).toBeInTheDocument(); // 4 goals in 3 hours
  expect(screen.getByRole("rowheader", { name: "Career" })).toBeInTheDocument();
  // The one-game season is under half the busiest season's games, so its 1.000 is no high.
  expect(screen.getAllByTitle("Career high").map((c) => c.textContent)).not.toContain("1.000");
});

test("a player with no seasons explains that history is still loading", async () => {
  window.location.hash = "#/players/8400009?type=playoffs";
  render(<App />);
  expect(
    await screen.findByText(/No playoff games are loaded for this player yet/),
  ).toBeInTheDocument();
});

test("the season table switches between box score and each NST situation", async () => {
  const nstRow = (situation: string, xgfPct: number) => ({
    seasonId: 19871988,
    label: "1987-88",
    situation,
    teams: "NFL",
    gp: 60,
    toi: 900,
    cfPct: 51,
    xgfPct,
    hdcfPct: 50,
    gfPct: 55,
    pdo: 1.01,
    offZoneStartPct: 52,
    ixg: 10,
    icf: 200,
  });
  const withNst = { ...skater, nst: [nstRow("5v5", 53.1), nstRow("all", 54.2)] };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      url.startsWith("/api/games/") || url.includes("/percentiles")
        ? new Promise<Response>(() => undefined)
        : Promise.resolve(new Response(JSON.stringify(withNst))),
    ),
  );
  window.location.hash = "#/players/8400001";
  render(<App />);
  const box = await screen.findByRole("button", { name: "Box score" });
  expect(box).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("rowheader", { name: "Career" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "NST 5v5" }));
  expect(screen.getByText("53.1")).toBeInTheDocument();
  expect(screen.queryByText("54.2")).toBeNull();
  expect(screen.queryByRole("rowheader", { name: "Career" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "NST all situations" }));
  expect(screen.getByText("54.2")).toBeInTheDocument();
});
