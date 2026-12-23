import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../App";
import { clearApiCache } from "../data";
import { leaderValue } from "./Leaders";

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));

const line = (id: number, name: string, values: Record<string, number | null>) => ({
  id,
  name,
  teams: "HAR",
  seasonId: null,
  position: "C",
  gp: 40,
  values,
});

const echo = {
  span: "season",
  seasonId: 20242025,
  teamId: null,
  gameType: 2,
  position: null,
  minGp: 10,
};

const boards = {
  ...echo,
  scope: "skaters",
  boards: [
    {
      key: "points",
      rows: [
        { rank: 1, line: line(1, "Avery Lund", { points: 61 }) },
        { rank: 2, line: line(2, "Blake Moreau", { points: 55 }) },
      ],
    },
    {
      key: "shootingPct",
      rows: [{ rank: 1, line: line(2, "Blake Moreau", { shootingPct: 18.25 }) }],
    },
  ],
};

const table = {
  ...echo,
  scope: "skaters",
  stat: "goals",
  total: 120,
  columns: ["points", "goals", "plusMinus", "toiPerGame"],
  rows: [
    {
      rank: 1,
      line: line(1, "Avery Lund", { points: 61, goals: 30, plusMinus: 7, toiPerGame: 1265 }),
    },
  ],
};

let calls: string[] = [];

beforeEach(() => {
  calls = [];
  localStorage.setItem("retropuck.adminKey", "k");
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(url);
      if (/^\/api\/leaders\/\w+\/\w+/.test(url)) return json(table);
      if (url.startsWith("/api/leaders/")) return json(boards);
      if (url.startsWith("/api/seasons/"))
        return json({
          seasonId: 20242025,
          label: "2024-25",
          gameType: 2,
          standings: [
            {
              teamId: 1,
              name: "Harbor City Comets",
              abbrev: "HAR",
              conference: null,
              division: null,
              gp: 40,
              wins: 25,
              losses: 15,
              otLosses: 0,
              ties: 0,
              points: 50,
              goalsFor: 130,
              goalsAgainst: 110,
            },
          ],
          pointsLeaders: [],
          goalieLeaders: [],
        });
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

test("leader values use the shared formats", () => {
  expect(leaderValue("rate", 0.9154)).toBe(".915");
  expect(leaderValue("pct", 18.25)).toBe("18.3");
  expect(leaderValue("signed", 4)).toBe("+4");
  expect(leaderValue("toi", 1265)).toBe("21:05");
  expect(leaderValue("count", null)).toBe("–");
});

test("season page shows league leader cards that open the full table", async () => {
  window.location.hash = "#/seasons/20242025";
  render(<App />);
  const link = await screen.findByRole("link", { name: "Points" });
  expect(link).toHaveAttribute("href", "#/leaders/skaters/points?season=20242025");
  expect(screen.getByText("18.3")).toBeInTheDocument();
  expect(screen.getByText(/Rates need 10\+ games played/)).toBeInTheDocument();
  expect(calls).toContain("/api/leaders/skaters?season=20242025&top=5");

  // The league map on this page has its own position switch.
  const panel = link.closest("section") as HTMLElement;
  fireEvent.click(within(panel).getByRole("button", { name: "Defense" }));
  await waitFor(() => {
    expect(calls).toContain("/api/leaders/skaters?season=20242025&pos=D&top=5");
  });
  fireEvent.click(within(panel).getByRole("button", { name: "Goalies" }));
  await waitFor(() => {
    expect(calls).toContain("/api/leaders/goalies?season=20242025&top=5");
  });
});

test("full table ranks one category and its headers switch category", async () => {
  window.location.hash = "#/leaders/skaters/goals?season=20242025";
  render(<App />);
  const table = await screen.findByRole("table");
  expect(calls).toContain("/api/leaders/skaters/goals?season=20242025");
  expect(within(table).getByRole("link", { name: "Avery Lund" })).toHaveAttribute(
    "href",
    "#/players/1",
  );
  expect(within(table).getByText("21:05")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Goals leaders" })).toBeInTheDocument();
  expect(screen.getByText(/120 ranked/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Seasons" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(within(table).getByRole("button", { name: "+/-" }));
  expect(window.location.hash).toBe("#/leaders/skaters/plusMinus?season=20242025");
});
