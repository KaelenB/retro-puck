import type { CalendarGame, GameCalendar, GameDetail } from "@retro-puck/api/game-views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "../App";
import { clearApiCache } from "../data";
import { monthWeeks, pickMonth, record, seasonMonths, shortLine } from "./calendar";

const HAR = { teamId: 1, name: "Harbour Gulls", abbrev: "HAR" };
const BAY = { teamId: 2, name: "Bayside Otters", abbrev: "BAY" };

const game = (
  gameId: number,
  date: string,
  homeScore: number | null,
  awayScore: number | null,
  extra: Partial<CalendarGame> = {},
): CalendarGame => ({
  gameId,
  date,
  startTimeUtc: `${date}T23:00:00Z`,
  gameType: 2,
  state: homeScore === null ? "FUT" : "OFF",
  lastPeriodType: homeScore === null ? null : "REG",
  home: { ...HAR, score: homeScore },
  away: { ...BAY, score: awayScore },
  teamId: HAR.teamId,
  result: homeScore === null || awayScore === null ? null : homeScore > awayScore ? "W" : "L",
  loaded: homeScore !== null,
  ...extra,
});

const calendar: GameCalendar = {
  kind: "team",
  id: 1,
  name: "Harbour Gulls",
  seasons: [20242025, 20232024],
  seasonId: 20242025,
  label: "2024-25",
  games: [
    game(2024020001, "2024-10-10", 3, 2),
    game(2024020002, "2024-11-02", 1, 4),
    game(2024020003, "2024-11-09", 2, 3, { result: "OTL", lastPeriodType: "OT" }),
    game(2024020004, "2024-11-20", 5, 0, { loaded: false }),
    game(2024020005, "2024-12-01", null, null),
  ],
};

const detail: GameDetail = {
  gameId: 2024020002,
  seasonId: 20242025,
  label: "2024-25",
  gameType: 2,
  date: "2024-11-02",
  startTimeUtc: "2024-11-02T23:00:00Z",
  state: "OFF",
  lastPeriodType: "REG",
  venue: "Fictional Arena",
  specialEvent: null,
  home: { ...HAR, score: 1 },
  away: { ...BAY, score: 4 },
  loaded: { boxscore: true, plays: true, shifts: false },
  periods: [{ period: "1st", home: { goals: 1, shots: 10 }, away: { goals: 4, shots: 12 } }],
  teamStats: [{ label: "Shots on goal", home: 10, away: 12 }],
  goals: [
    {
      period: "1st",
      time: 125,
      teamId: 2,
      scorer: { playerId: 9, name: "Avery Stone", total: 7 },
      assists: [],
      strength: "PP",
      shotType: "wrist",
      homeScore: 0,
      awayScore: 1,
    },
  ],
  penalties: [],
  shootout: [],
  shots: [
    { teamId: 2, x: -70, y: 4, kind: "goal", period: "1st", time: 125, shooter: "Avery Stone" },
  ],
  skaters: {
    home: [],
    away: [
      {
        playerId: 9,
        name: "Avery Stone",
        position: "C",
        goals: 1,
        assists: 0,
        points: 1,
        plusMinus: 1,
        pim: 0,
        shots: 3,
        hits: 1,
        blocks: 0,
        faceoffPct: 0.5,
        toi: 1100,
        shifts: null,
      },
    ],
  },
  goalies: { home: [], away: [] },
};

describe("calendar helpers", () => {
  test("months span the schedule", () => {
    expect(seasonMonths(calendar.games)).toEqual(["2024-10", "2024-11", "2024-12"]);
  });

  test("open on this month in season, else the last month played", () => {
    const months = seasonMonths(calendar.games);
    expect(pickMonth(months, calendar.games, null, "2024-11-15")).toBe("2024-11");
    expect(pickMonth(months, calendar.games, "2024-10", "2024-11-15")).toBe("2024-10");
    expect(pickMonth(months, calendar.games, "1999-01", "2025-06-01")).toBe("2024-11");
    expect(pickMonth(months, calendar.games, null, "2024-01-01")).toBe("2024-10");
  });

  test("weeks start on Sunday", () => {
    const weeks = monthWeeks("2024-12");
    expect(weeks[0]?.[0]).toBe("2024-12-01");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(monthWeeks("2024-11")[0]?.slice(0, 6)).toEqual([
      null,
      null,
      null,
      null,
      null,
      "2024-11-01",
    ]);
  });

  test("record and short lines", () => {
    expect(record(calendar.games)).toBe("2-1-1");
    expect(
      shortLine({
        kind: "skater",
        goals: 2,
        assists: 1,
        points: 3,
        plusMinus: 0,
        shots: 4,
        pim: 0,
        toi: 900,
      }),
    ).toBe("2G 1A");
    expect(
      shortLine({
        kind: "goalie",
        decision: "W",
        shotsAgainst: 30,
        saves: 28,
        goalsAgainst: 2,
        toi: 3600,
      }),
    ).toBe(".933");
  });
});

let calls: string[] = [];
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));

beforeEach(() => {
  calls = [];
  localStorage.setItem("retropuck.adminKey", "k");
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(url);
      if (url.includes("/lineup")) return new Promise<Response>(() => undefined);
      if (url.startsWith("/api/games/teams/")) return json(calendar);
      if (url === "/api/games/2024020002") return json(detail);
      if (url.startsWith("/api/teams/1/seasons/"))
        return json({
          teamId: 1,
          name: "Harbour Gulls",
          seasonId: 20242025,
          label: "2024-25",
          gameType: 2,
          record: null,
          skaters: [],
          goalies: [],
        });
      if (url.startsWith("/api/teams/1"))
        return json({ teamId: 1, name: "Harbour Gulls", gameType: 2, seasons: [] });
      return new Promise<Response>(() => undefined);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  clearApiCache();
  window.location.hash = "";
});

test("team page calendar opens on the asked month and links to games", async () => {
  window.location.hash = "#/teams/1?season=20242025&month=2024-11";
  render(<App />);
  expect(await screen.findByRole("heading", { name: "November 2024" })).toBeInTheDocument();
  expect(calls).toContain("/api/games/teams/1?season=20242025");
  const table = screen.getByRole("table", { name: /Harbour Gulls games/ });
  const win = within(table).getByRole("link", { name: /Nov 2, vs Bayside Otters, loss 1-4/ });
  expect(win).toHaveAttribute("href", "#/games/2024020002");
  expect(within(table).getByRole("link", { name: /overtime loss 2-3 OT/ })).toBeInTheDocument();
  expect(within(table).getByRole("link", { name: /box score not loaded yet/ })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "December 2024" })).toHaveAttribute(
    "href",
    "#/teams/1?season=20242025&month=2024-12",
  );
});

test("game review shows the score, scoring and the box score", async () => {
  window.location.hash = "#/games/2024020002";
  render(<App />);
  expect(await screen.findByText("Final")).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "Avery Stone" })).toHaveLength(2);
  expect(screen.getByText("PP")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: /Shot map/ })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Bayside Otters skaters" })).toBeInTheDocument();
});

test("goals and shots by period share one table, so their columns line up", async () => {
  window.location.hash = "#/games/2024020002";
  render(<App />);
  const region = await screen.findByRole("region", { name: "Goals and shots by period" });
  const tables = within(region).getAllByRole("table");
  expect(tables).toHaveLength(1);
  const rows = within(tables[0] as HTMLElement).getAllByRole("row");
  const widths = rows.map((r) => r.children.length);
  expect(new Set(widths).size).toBe(1);
  expect(rows.map((r) => r.firstElementChild?.textContent)).toEqual([
    "Goals",
    "BAY",
    "HAR",
    "Shots",
    "BAY",
    "HAR",
  ]);
});

test("box score uses the shared formats", async () => {
  window.location.hash = "#/games/2024020002";
  render(<App />);
  const region = await screen.findByRole("region", { name: "Bayside Otters skaters" });
  const row = within(region).getByRole("row", { name: /Avery Stone/ });
  // FO% one decimal without a sign, TOI minutes:seconds, missing shifts an en dash.
  expect(within(row).getByText("50.0")).toBeInTheDocument();
  expect(within(row).getByText("18:20")).toBeInTheDocument();
  expect(screen.getByText("Saturday, November 2, 2024 · Fictional Arena")).toBeInTheDocument();
});

test("goals and penalties share one timeline, and the box score switches teams", async () => {
  const withPenalty = {
    ...detail,
    penalties: [
      {
        period: "1st",
        time: 60,
        teamId: 1,
        player: { playerId: 12, name: "Rory Vance", total: null },
        infraction: "hooking",
        minutes: 2,
      },
    ],
    goalies: {
      away: [],
      home: [
        {
          playerId: 30,
          name: "Kit Marlow",
          decision: "L",
          shotsAgainst: 12,
          saves: 8,
          goalsAgainst: 4,
          svPct: 0.667,
          toi: 3600,
        },
      ],
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(withPenalty)))),
  );
  window.location.hash = "#/games/2024020002";
  render(<App />);
  const title = await screen.findByRole("heading", { name: /Scoring and penalties/ });
  const items = within(title.closest("section") as HTMLElement)
    .getAllByRole("listitem")
    .map((li) => li.textContent);
  expect(items[0]).toMatch(/1:00.*Rory Vance.*Hooking.*2 min/);
  expect(items[1]).toMatch(/2:05.*Avery Stone/);

  expect(screen.getByRole("region", { name: "Bayside Otters skaters" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: HAR.name }));
  expect(screen.queryByRole("region", { name: "Bayside Otters skaters" })).toBeNull();
  expect(screen.getByRole("region", { name: `${HAR.name} goalies` })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Kit Marlow" })).toBeInTheDocument();
});
