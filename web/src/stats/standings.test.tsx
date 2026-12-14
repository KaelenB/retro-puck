import type { StandingsResponse, StandingsTeam } from "@retro-puck/api/views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../App";
import { clearApiCache } from "../data";

const wl = { wins: 0, losses: 0, otLosses: 0, ties: 0 };

function club(
  teamId: number,
  name: string,
  points: number,
  over: Partial<StandingsTeam> = {},
): StandingsTeam {
  return {
    teamId,
    name,
    abbrev: null,
    conference: null,
    division: null,
    gp: 10,
    wins: points / 2,
    losses: 10 - points / 2,
    otLosses: 0,
    ties: 0,
    points,
    pointsPct: points / 20,
    rw: points / 2,
    row: points / 2,
    shootoutWins: 0,
    shootoutLosses: 0,
    goalsFor: 30,
    goalsAgainst: 30,
    home: wl,
    away: wl,
    lastTen: wl,
    streak: "W1",
    remaining: 72,
    pace: Math.round(points * 8.2),
    clinch: null,
    ...over,
  };
}

const unaligned: StandingsResponse = {
  seasonId: 20262027,
  label: "2026-27",
  seasons: [
    { seasonId: 20262027, label: "2026-27" },
    { seasonId: 20252026, label: "2025-26" },
  ],
  gamesPerTeam: 82,
  through: "2026-12-13",
  complete: false,
  otLossPoint: true,
  teams: [
    club(1, "Harbor City Comets", 14),
    club(2, "Pine Falls Pilots", 14, { gp: 11, pace: 104 }),
  ],
  league: [
    { teamId: 1, by: null },
    { teamId: 2, by: "gp" },
  ],
  conferences: [],
  divisions: [],
  wildCard: null,
  playoffs: null,
  playoffsHypothetical: false,
};

let calls: string[] = [];
let response: StandingsResponse = unaligned;

beforeEach(() => {
  calls = [];
  response = unaligned;
  localStorage.setItem("retropuck.adminKey", "k");
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(url);
      if (url.startsWith("/api/standings"))
        return Promise.resolve(new Response(JSON.stringify(response)));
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

test("league view ranks with the tiebreak tag and sorts by a column", async () => {
  window.location.hash = "#/standings?view=league";
  render(<App />);
  const table = await screen.findByRole("table");
  const rows = within(table).getAllByRole("row");
  expect(rows[1]).toHaveTextContent("Harbor City Comets");
  expect(within(rows[2] as HTMLElement).getByTitle(/fewer games played/)).toHaveTextContent("GP");
  expect(calls).toContain("/api/standings");
  expect(screen.getByRole("link", { name: "League" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(within(table).getByRole("button", { name: "GP" }));
  expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Pine Falls Pilots");
  expect(screen.getByText(/Sorted by games played/)).toBeInTheDocument();
});

test("without alignment the wild-card view explains and the season picker switches", async () => {
  window.location.hash = "#/standings";
  render(<App />);
  expect(await screen.findByText(/alignment for 2026-27 isn't loaded yet/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Season"), { target: { value: "20252026" } });
  expect(window.location.hash).toBe("#/standings?season=20252026");
});

test("no games at all is a calm empty state", async () => {
  response = { ...unaligned, seasonId: null, label: null, seasons: [], teams: [], league: [] };
  window.location.hash = "#/standings";
  render(<App />);
  expect(await screen.findByText(/No standings yet/)).toBeInTheDocument();
});
