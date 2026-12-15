import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../App";
import { clearApiCache } from "../data";

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));

const season = {
  seasonId: 20232024,
  label: "2023-24",
  gameType: 2,
  standings: [
    {
      teamId: 22,
      name: "Edmonton Oilers",
      abbrev: "EDM",
      conference: null,
      division: "Pacific",
      gp: 2,
      wins: 1,
      losses: 0,
      otLosses: 1,
      ties: 0,
      points: 3,
      goalsFor: 6,
      goalsAgainst: 4,
    },
  ],
  pointsLeaders: [
    {
      playerId: 8478402,
      name: "Connor McDavid",
      teams: "EDM",
      gp: 2,
      goals: 2,
      assists: 3,
      points: 5,
    },
  ],
  goalieLeaders: [
    {
      playerId: 8479973,
      name: "Stuart Skinner",
      teams: "EDM",
      gp: 2,
      wins: 1,
      svPct: 0.92,
      gaa: 1.97,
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
      if (url.startsWith("/api/seasons/")) return json(season);
      if (url === "/api/seasons") return json([]);
      if (url.startsWith("/api/players?q=")) {
        return json([
          {
            playerId: 8478402,
            name: "Connor McDavid",
            position: "C",
            lastSeason: 20232024,
            teams: "EDM",
          },
        ]);
      }
      if (url.startsWith("/api/players/"))
        return Promise.resolve(new Response("{}", { status: 404 }));
      return new Promise<Response>(() => undefined);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  clearApiCache();
  window.location.hash = "";
});

test("season page shows standings with the OT loss point and leaders", async () => {
  window.location.hash = "#/seasons/20232024";
  render(<App />);
  expect(await screen.findByRole("link", { name: "Edmonton Oilers" })).toHaveAttribute(
    "href",
    "#/teams/22/20232024",
  );
  expect(screen.getByRole("heading", { name: "2023-24" })).toBeInTheDocument();
  expect(screen.getByText(".920")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Connor McDavid" })).toHaveAttribute(
    "href",
    "#/players/8478402",
  );
  expect(calls).toContain("/api/seasons/20232024");
});

test("season page names the tab, signs the goal differential and explains headers", async () => {
  window.location.hash = "#/seasons/20232024";
  render(<App />);
  await screen.findByRole("link", { name: "Edmonton Oilers" });
  // The title is set in an effect, which can land a tick after the table renders.
  await waitFor(() => {
    expect(document.title).toBe("2023-24 season · retro-puck");
  });
  expect(screen.getByText("+2")).toBeInTheDocument();
  expect(screen.getAllByTitle("Games played").length).toBeGreaterThan(0);
});

test("playoffs toggle asks the API for playoff games", async () => {
  window.location.hash = "#/seasons/20232024?type=playoffs";
  render(<App />);
  await screen.findByRole("link", { name: "Edmonton Oilers" });
  expect(calls).toContain("/api/seasons/20232024?type=playoffs");
  expect(screen.getByRole("link", { name: "Playoffs" })).toHaveAttribute("aria-current", "page");
});

test("player search waits for two letters, then lists matches", async () => {
  window.location.hash = "#/players";
  render(<App />);
  const box = screen.getByLabelText("Search players");
  fireEvent.change(box, { target: { value: "m" } });
  expect(screen.getByText("Type at least two letters.")).toBeInTheDocument();
  fireEvent.change(box, { target: { value: "mcd" } });
  expect(await screen.findByRole("link", { name: "Connor McDavid" })).toBeInTheDocument();
  expect(calls.filter((c) => c.startsWith("/api/players?q="))).toEqual(["/api/players?q=mcd"]);
});

test("unknown player says so", async () => {
  window.location.hash = "#/players/1";
  render(<App />);
  expect(await screen.findByText("No such player.")).toBeInTheDocument();
});

test("nav marks the current section", () => {
  window.location.hash = "#/teams";
  render(<App />);
  expect(screen.getByRole("link", { name: "Teams" })).toHaveAttribute("aria-current", "page");
});
