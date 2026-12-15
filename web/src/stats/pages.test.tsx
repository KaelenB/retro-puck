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

const record = (seasonId: number, label: string, wins: number) => ({
  seasonId,
  label,
  abbrev: "EDM",
  division: "Pacific",
  gp: 82,
  wins,
  losses: 82 - wins - 2,
  otLosses: 2,
  ties: 0,
  points: 2 * wins + 2,
  goalsFor: 250,
  goalsAgainst: 240,
});

const team = {
  teamId: 22,
  name: "Edmonton Oilers",
  gameType: 2,
  seasons: [record(20232024, "2023-24", 49), record(20222023, "2022-23", 50)],
};

const roster = (url: string) => {
  const seasonId = Number(/seasons\/(\d{8})/.exec(url)?.[1]);
  const rec = team.seasons.find((s) => s.seasonId === seasonId) ?? null;
  return {
    teamId: 22,
    name: "Edmonton Oilers",
    seasonId,
    label: rec?.label ?? "",
    gameType: 2,
    record: rec,
    skaters: [
      {
        playerId: 8478402,
        name: "Connor McDavid",
        position: "C",
        gp: 82,
        goals: 40,
        assists: 60,
        points: 100,
        plusMinus: 10,
        pim: 20,
        shots: 300,
        toiPerGame: 1300,
      },
    ],
    goalies: [],
  };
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
      if (url.startsWith("/api/teams/22/seasons/")) return json(roster(url));
      if (url.startsWith("/api/teams/22")) return json(team);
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

test("team page opens on the latest season with record, roster and history", async () => {
  window.location.hash = "#/teams/22";
  render(<App />);
  expect(await screen.findByRole("link", { name: "Connor McDavid" })).toBeInTheDocument();
  expect(calls).toContain("/api/teams/22/seasons/20232024");
  expect(screen.getByRole("heading", { name: "Edmonton Oilers" })).toBeInTheDocument();
  expect(screen.getByLabelText("Record")).toHaveTextContent("49-31-2");
  expect(screen.getByRole("link", { name: "2023-24" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "2022-23" })).toHaveAttribute(
    "href",
    "#/teams/22/20222023",
  );
  expect(screen.getByLabelText("Season")).toHaveValue("20232024");
});

test("team page takes the season from the path", async () => {
  window.location.hash = "#/teams/22/20222023";
  render(<App />);
  await screen.findByRole("link", { name: "Connor McDavid" });
  expect(calls).toContain("/api/teams/22/seasons/20222023");
  expect(screen.getByLabelText("Record")).toHaveTextContent("50-30-2");
  await waitFor(() => {
    expect(document.title).toBe("Edmonton Oilers 2022-23 · retro-puck");
  });
});
