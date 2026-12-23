import {
  metricOf,
  type AnalyticsTable,
  type Metric,
  type PlayerPercentiles,
  type Standing,
} from "@retro-puck/api/analytics-views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { clearApiCache } from "../data";
import { LeagueMap } from "./LeagueMap";
import { PlayerPercentileTable, PlayerProfilePanel, TeamProfilePanel } from "./panels";
import { band, bandClass, extremes } from "./percentile";
import { axisOf, median, niceTicks } from "./scale";

const st = (value: number, pct: number | null, rank: number | null = 1): Standing => ({
  value,
  pct,
  rank: pct === null ? null : rank,
  of: pct === null ? null : 380,
});
const must = (key: string): Metric => {
  const m = metricOf("skaters", key);
  if (m === undefined) throw new Error(key);
  return m;
};

const data: PlayerPercentiles = {
  playerId: 1,
  scope: "skaters",
  group: "F",
  gameType: 2,
  seasons: [
    {
      seasonId: 20242025,
      label: "2024-25",
      teams: "HCG",
      gp: 82,
      metrics: { goals_60: st(1.24, 88, 46), xga_60: st(3.1, 12, 335), toi_gp: st(1180, 91, 35) },
    },
    // A call-up season: values, but no standing.
    {
      seasonId: 20252026,
      label: "2025-26",
      teams: "HCG",
      gp: 4,
      metrics: { goals_60: st(3, null) },
    },
  ],
};

const team = (id: number, xgf: number, xga: number): AnalyticsTable["rows"][number] => ({
  id,
  name: `Team ${String(id)}`,
  teams: `T${String(id)}`,
  group: null,
  gp: 82,
  metrics: { xgf_60: st(xgf, 50, id), xga_60: st(xga, 50, id) },
});
const league: AnalyticsTable = {
  scope: "teams",
  seasonId: 20242025,
  label: "2024-25",
  gameType: 2,
  rows: [team(1, 2.5, 2.1), team(2, 3, 3), team(3, 2, 2.5)],
};

let urls: string[] = [];
beforeEach(() => {
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      urls.push(url);
      return Promise.resolve(new Response(JSON.stringify(league)));
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearApiCache();
});

test("bands, neutral metrics and extremes", () => {
  expect([1, 19, 20, 50, 79, 80, 99].map(band)).toEqual([0, 0, 1, 2, 3, 4, 4]);
  expect(bandClass(must("goals_60"), st(1, 90))).toBe("pct-4");
  expect(bandClass(must("toi_gp"), st(1, 90))).toBe("pct-context");
  expect(bandClass(must("goals_60"), st(1, null))).toBe("pct-none");
  const found = extremes(
    [must("goals_60"), must("xga_60"), must("toi_gp")],
    data.seasons[0]?.metrics ?? {},
  );
  expect(found.best.map((m) => m.key)).toEqual(["goals_60"]);
  expect(found.worst.map((m) => m.key)).toEqual(["xga_60"]);
});

test("axis scale: round ticks, median, and a flip when lower is better", () => {
  expect(niceTicks(2.03, 2.97, 5)).toEqual([2.2, 2.4, 2.6, 2.8]);
  expect(niceTicks(1, 1)).toEqual([1]);
  expect([median([3, 1, 2]), median([1, 2, 3, 4])]).toEqual([2, 2.5]);
  const up = axisOf([1, 2, 3], false);
  const down = axisOf([1, 2, 3], true);
  expect(up.at(3)).toBeGreaterThan(up.at(1));
  expect(down.at(3)).toBeLessThan(down.at(1));
});

test("the profile opens on the latest ranked season and explains a bar", () => {
  render(<PlayerProfilePanel data={data} />);
  expect(screen.getByText("Among forwards, 2024-25")).toBeInTheDocument();
  const bar = screen.getByRole("button", { name: /^Goals \/ 60: 1.24, 46th of 380 forwards/ });
  expect(within(bar).getByText("88")).toBeInTheDocument();
  fireEvent.focus(bar);
  expect(screen.getByText(/Goals per 60 minutes at 5v5\.$/)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Profile season"), { target: { value: "20252026" } });
  expect(screen.getByText("Too few games in 2025-26 to rank.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /too small a sample to rank/ })).toBeInTheDocument();
});

test("a player who never qualified gets no profile", () => {
  const { container } = render(
    <PlayerProfilePanel data={{ ...data, seasons: data.seasons.slice(1) }} />,
  );
  expect(container).toBeEmptyDOMElement();
});

test("the percentile table swaps percentiles for values", () => {
  render(<PlayerPercentileTable data={data} />);
  const row = screen.getByRole("rowheader", { name: "2024-25" }).closest("tr");
  expect(row).toHaveTextContent("88");
  fireEvent.click(screen.getByRole("button", { name: "Value" }));
  expect(row).toHaveTextContent("1.24");
  expect(row).toHaveTextContent("19:40");
});

test("team profile shows ranks, and nothing for a season without data", async () => {
  const { container, unmount } = render(
    <TeamProfilePanel teamId="2" seasonId="20242025" type="regular" />,
  );
  expect(await screen.findByText("Rank of 3 teams, 2024-25")).toBeInTheDocument();
  expect(container.querySelector(".pct-badge")).toHaveTextContent("2");
  unmount();
  const other = render(<TeamProfilePanel teamId="9" seasonId="20242025" type="regular" />);
  await vi.waitFor(() => {
    expect(other.container).toBeEmptyDOMElement();
  });
});

test("the league map asks for its two metrics and has a table view", async () => {
  const { container } = render(<LeagueMap seasonId="20242025" type="playoffs" team="1" />);
  expect(await screen.findByText("3 teams")).toBeInTheDocument();
  expect(urls).toEqual(["/api/analytics/teams/20242025?metrics=xgf_60,xga_60&type=playoffs"]);
  expect(container.querySelectorAll(".map-dot")).toHaveLength(3);
  expect(container.querySelectorAll(".map-dot.own")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Team 1", hidden: true })).toHaveAttribute(
    "href",
    "#/teams/1/20242025?type=playoffs",
  );
  fireEvent.click(screen.getByRole("button", { name: "Forwards" }));
  await vi.waitFor(() => {
    expect(urls.at(-1)).toContain("/api/analytics/skaters/20242025?team=1&metrics=ixg_60");
  });
});
