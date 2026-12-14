import type { CoverageResponse } from "@retro-puck/api/coverage";
import { apiFetch } from "../auth";

export type { CoverageResponse, CoverageRow } from "@retro-puck/api/coverage";

export async function fetchCoverage(signal?: AbortSignal): Promise<CoverageResponse> {
  const res = await apiFetch("/api/coverage", { signal });
  if (!res.ok) throw new Error(`coverage request failed: ${String(res.status)}`);
  return (await res.json()) as CoverageResponse;
}

export const DATASET_LABELS: Record<string, string> = {
  "nhl.game": "NHL games",
  "nhl.season": "NHL season schedules",
  "nhl.season_meta": "NHL season alignment",
  "nst.teamtable": "NST team tables",
  "nst.skaters_std": "NST skaters (individual)",
  "nst.skaters_oi": "NST skaters (on-ice)",
  "nst.goalies": "NST goalies",
};

/** "about 3 days", "about 5 hours", "under an hour", "complete", "paused" or "not running". */
export function formatEta(hours: number | null, paused = false): string {
  if (paused) return "paused";
  if (hours === null) return "not running (speed 0)";
  if (hours <= 0) return "complete";
  if (hours < 1) return "under an hour";
  if (hours < 48) return `about ${String(Math.round(hours))} hours`;
  return `about ${String(Math.round(hours / 24))} days`;
}

/** Five-step scale used for cell colours. */
export function bucket(pct: number, available: number): string {
  if (available === 0) return "na";
  if (pct >= 100) return "b4";
  if (pct >= 75) return "b3";
  if (pct >= 50) return "b2";
  if (pct >= 25) return "b1";
  return "b0";
}

/** "1917-18" from 19171918. */
export function seasonLabel(seasonId: number): string {
  const start = Math.floor(seasonId / 10000);
  return `${String(start)}-${String(seasonId % 100).padStart(2, "0")}`;
}
