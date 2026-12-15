import type {
  GameShifts,
  LineupGame,
  LineupPlayer,
  ShiftPlayer,
  TeamLineup,
} from "@retro-puck/api/game-views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { clearApiCache } from "../data";
import { LineupChart, lineupReadout, monthTicks, toiStep } from "./LineupChart";
import { periodOffsets, ShiftChart, shiftReadout } from "./ShiftChart";

// Fictional teams and players.
const HAR = { teamId: 1, name: "Harbour Gulls", abbrev: "HAR", score: 3 };
const BAY = { teamId: 2, name: "Bayside Otters", abbrev: "BAY", score: 2 };

const shifts: GameShifts = {
  gameId: 2024020001,
  gameType: 2,
  home: HAR,
  away: BAY,
  periods: [
    { period: 1, label: "1st", length: 1200 },
    { period: 2, label: "2nd", length: 1200 },
    { period: 3, label: "3rd", length: 1200 },
    { period: 4, label: "OT", length: 151 },
  ],
  players: {
    home: [
      {
        playerId: 11,
        name: "Avery Stone",
        position: "C",
        group: "F",
        toi: 130,
        shifts: [
          { period: 1, start: 0, end: 45 },
          { period: 4, start: 66, end: 151 },
        ],
      },
      {
        playerId: 12,
        name: "Jordan Pike",
        position: "G",
        group: "G",
        toi: 3751,
        shifts: [{ period: 1, start: 0, end: 1200 }],
      },
    ],
    away: [
      {
        playerId: 21,
        name: "Casey Moor",
        position: "D",
        group: "D",
        toi: 60,
        shifts: [{ period: 2, start: 100, end: 160 }],
      },
    ],
  },
  events: [
    { kind: "goal", period: 1, time: 30, teamId: 1, label: "Goal, Avery Stone (PP)" },
    { kind: "penalty", period: 2, time: 120, teamId: 2, label: "Penalty, Casey Moor, 2 min" },
  ],
};

const lineup: TeamLineup = {
  teamId: 1,
  name: "Harbour Gulls",
  seasonId: 20242025,
  label: "2024-25",
  gameType: 2,
  games: [
    { gameId: 1, date: "2024-10-10", home: true, opponent: "BAY", result: "W" },
    { gameId: 2, date: "2024-10-20", home: false, opponent: "BAY", result: "OTL" },
    { gameId: 3, date: "2024-11-05", home: false, opponent: "PIN", result: "L" },
  ],
  players: [
    {
      playerId: 11,
      name: "Avery Stone",
      position: "C",
      group: "F",
      games: [{ toi: 1100 }, null, { toi: 1300 }],
    },
    {
      playerId: 12,
      name: "Jordan Pike",
      position: "G",
      group: "G",
      games: [{ toi: 3600 }, { toi: 0 }, { toi: 1500 }],
    },
  ],
};

describe("helpers", () => {
  test("periods run end to end on one game clock", () => {
    expect([...periodOffsets(shifts.periods)]).toEqual([
      [1, 0],
      [2, 1200],
      [3, 2400],
      [4, 3600],
    ]);
  });

  test("shift readout uses the shared time format", () => {
    expect(shiftReadout(shifts.players.home[0] as ShiftPlayer, 1, "OT")).toBe(
      "Avery Stone, shift 2 of 2: OT 1:06 to 2:31 (1:25)",
    );
  });

  test("ice time steps", () => {
    expect([600, 800, 1000, 1300].map((s) => toiStep("F", s))).toEqual([
      "step-1",
      "step-2",
      "step-3",
      "step-4",
    ]);
    expect([0, 1500, 3600].map((s) => toiStep("G", s))).toEqual(["backup", "step-2", "step-4"]);
    expect(toiStep("D", null)).toBe("step-na");
  });

  test("lineup readouts and month ticks", () => {
    const [stone, pike] = lineup.players as [LineupPlayer, LineupPlayer];
    const [first, second] = lineup.games as [LineupGame, LineupGame];
    expect(lineupReadout(stone, first, { toi: 1100 })).toBe(
      "Avery Stone: Oct 10 vs BAY (W), 18:20 TOI",
    );
    expect(lineupReadout(pike, second, { toi: 0 })).toBe(
      "Jordan Pike: Oct 20 @ BAY (OTL), dressed as the backup",
    );
    expect(monthTicks(lineup.games)).toEqual([
      { at: 0, label: "Oct", major: true },
      { at: 2, label: "Nov", major: true },
    ]);
  });
});

describe("charts", () => {
  const json = (body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  beforeEach(() => {
    localStorage.setItem("retropuck.adminKey", "k");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/games/2024020001/shifts") return json(shifts);
        if (url === "/api/games/teams/1/lineup?season=20242025") return json(lineup);
        return new Promise<Response>(() => undefined);
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    clearApiCache();
  });

  test("shift chart: rows by team and group, readout on tap, table view", async () => {
    const { container } = render(<ShiftChart gameId={2024020001} />);
    const chart = await screen.findByRole("region", { name: "Shift chart" });
    expect(within(chart).getByText("BAY defense")).toBeInTheDocument();
    expect(within(chart).getByText("HAR forwards")).toBeInTheDocument();
    expect(within(chart).getByText("HAR goalies")).toBeInTheDocument();
    // Empty groups are left out.
    expect(within(chart).queryByText("BAY forwards")).toBeNull();
    const bars = container.querySelectorAll(".gantt-bar");
    expect(bars).toHaveLength(4);
    // Away rows come first. The OT shift starts at 60:00 + 1:06 of a 62:31 game.
    expect((bars[2] as HTMLElement).style.left).toBe(`${((100 * 3666) / 3751).toFixed(3)}%`);
    fireEvent.click(bars[2] as HTMLElement);
    expect(screen.getByText("Avery Stone, shift 2 of 2: OT 1:06 to 2:31 (1:25)")).toBeVisible();
    fireEvent.click(container.querySelector(".gantt-marker.goal") as HTMLElement);
    expect(screen.getByText("1st 0:30 HAR: Goal, Avery Stone (PP)")).toBeVisible();
    const table = screen.getByRole("region", { name: "Harbour Gulls shifts" });
    expect(within(table).getByText("1st 0:00-0:45, OT 1:06-2:31")).toBeInTheDocument();
  });

  test("lineup chart: a cell per game in the lineup, gaps for games out", async () => {
    const { container } = render(<LineupChart teamId="1" seasonId="20242025" type="regular" />);
    await screen.findByRole("region", { name: "Lineup by game" });
    const rows = container.querySelectorAll(".gantt-group .gantt-row:not(.gantt-group-head)");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.querySelectorAll(".gantt-bar")).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("2 GP");
    // The backup start counts as in the lineup but not as a game played.
    expect(rows[1]?.querySelectorAll(".gantt-bar.backup")).toHaveLength(1);
    expect(rows[1]?.textContent).toContain("2 GP");
    const table = screen.getByRole("region", { name: "Lineup by player" });
    expect(within(table).getByText("1: Oct 20")).toBeInTheDocument();
    expect(within(table).getByText("Every game")).toBeInTheDocument();
  });
});
