import { render, screen } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import type { CoverageResponse } from "./api";
import { formatEta } from "./api";
import { CoveragePage } from "./CoveragePage";

const row = (seasonId: number, dataset: string, over: Partial<CoverageResponse["rows"][0]>) => ({
  source: dataset.split(".")[0] ?? "",
  dataset,
  seasonId,
  expected: 10,
  done: 5,
  failed: 0,
  unavailable: 0,
  missing: 5,
  pct: 50,
  ...over,
});

function mockCoverage(body: Partial<CoverageResponse>) {
  const full: CoverageResponse = {
    rows: [
      row(20242025, "nhl.game", {}),
      row(20242025, "nst.teamtable", { done: 14, missing: 0, expected: 14, pct: 100 }),
      row(20052006, "nhl.game", { done: 10, missing: 0, pct: 100 }),
      row(20052006, "nst.teamtable", {
        expected: 14,
        unavailable: 14,
        done: 0,
        missing: 0,
        pct: 0,
      }),
    ],
    totals: { expected: 48, done: 29, failed: 0, unavailable: 14, missing: 5, pct: 85.29 },
    etaHours: 90,
    nstOnHold: false,
    failures: [],
    ...body,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(full), { status: 200 }))),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("renders a cell per season and dataset", async () => {
  mockCoverage({});
  render(<CoveragePage />);
  expect(await screen.findByText("2024-25")).toBeInTheDocument();
  expect(screen.getByText("2005-06")).toBeInTheDocument();
  expect(screen.getByText("50%")).toBeInTheDocument();
  expect(screen.getAllByText("100%")).toHaveLength(2);
  expect(screen.getByText("85.3%")).toBeInTheDocument();
});

test("shows n/a when all unavailable", async () => {
  mockCoverage({});
  render(<CoveragePage />);
  expect(await screen.findByText("n/a")).toBeInTheDocument();
});

test("shows NST paused banner", async () => {
  mockCoverage({ nstOnHold: true });
  render(<CoveragePage />);
  expect(await screen.findByText(/NST paused/)).toBeInTheDocument();
});

test("shows ETA", async () => {
  mockCoverage({ etaHours: 90 });
  render(<CoveragePage />);
  expect(await screen.findByText("about 4 days")).toBeInTheDocument();
});

test("formatEta", () => {
  expect(formatEta(0)).toBe("complete");
  expect(formatEta(0.4)).toBe("under an hour");
  expect(formatEta(5.2)).toBe("about 5 hours");
});
