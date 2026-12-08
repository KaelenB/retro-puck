import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";

/** Matches retropuck.acq.planner: NST refills 150 tokens per 5 minutes. */
const NST_TOKENS_PER_HOUR = 150 * 12;
/** Matches retropuck.acq.runner.DEFAULT_NHL_HOURLY_CAP. */
const NHL_CALLS_PER_HOUR = 600;
/** Prefix of retropuck.acq.runner.NST_KEY_PENDING, written on the row that got the 401. */
const NST_PENDING_PREFIX = "NST key pending";

export interface CoverageCounts {
  expected: number;
  done: number;
  failed: number;
  unavailable: number;
  missing: number;
  /** done / (expected - unavailable) as a percentage, 0 when nothing is available. */
  pct: number;
}

export interface CoverageRow extends CoverageCounts {
  source: string;
  dataset: string;
  seasonId: number;
}

export interface CoverageResponse {
  rows: CoverageRow[];
  totals: CoverageCounts;
  /** Hours until every missing unit is fetched at the current limits. */
  etaHours: number;
  /** True while NST answers 401 (key pending or rejected). */
  nstOnHold: boolean;
  failures: { source: string; dataset: string; key: string; lastError: string | null }[];
}

const query = z.object({ source: z.enum(["nhl", "nst"]).optional() });

function pct(done: number, expected: number, unavailable: number): number {
  const available = expected - unavailable;
  return available > 0 ? Math.round((10000 * done) / available) / 100 : 0;
}

export function coverageRoutes(db: Kysely<DB>) {
  return new Hono().get("/", zValidator("query", query), async (c) => {
    const { source } = c.req.valid("query");

    const stamp = await db
      .selectFrom("acq.work_item")
      .select([
        sql<string>`coalesce(extract(epoch from max(updated_at))::text, '0')`.as("ts"),
        sql<string>`count(*)::text`.as("n"),
      ])
      .$if(source !== undefined, (q) => q.where("source", "=", source ?? ""))
      .executeTakeFirstOrThrow();
    const etag = `W/"cov-${source ?? "all"}-${stamp.ts}-${stamp.n}"`;
    c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=300");
    c.header("ETag", etag);
    if (c.req.header("If-None-Match") === etag) return c.body(null, 304);

    const raw = await db
      .selectFrom("acq.coverage")
      .selectAll()
      .$if(source !== undefined, (q) => q.where("source", "=", source ?? ""))
      .orderBy("season_id", "desc")
      .orderBy("source")
      .orderBy("dataset")
      .execute();
    const rows: CoverageRow[] = raw.map((r) => ({
      source: r.source ?? "",
      dataset: r.dataset ?? "",
      seasonId: r.season_id ?? 0,
      expected: r.expected ?? 0,
      done: r.done ?? 0,
      failed: r.failed ?? 0,
      unavailable: r.unavailable ?? 0,
      missing: r.missing ?? 0,
      pct: Number(r.pct ?? 0),
    }));

    const sum = (k: keyof CoverageCounts): number => rows.reduce((acc, r) => acc + r[k], 0);
    const totals: CoverageCounts = {
      expected: sum("expected"),
      done: sum("done"),
      failed: sum("failed"),
      unavailable: sum("unavailable"),
      missing: sum("missing"),
      pct: 0,
    };
    totals.pct = pct(totals.done, totals.expected, totals.unavailable);

    const remaining = await db
      .selectFrom("acq.work_item")
      .select(["source", sql<string>`sum(cost)::text`.as("cost")])
      .where("status", "=", "missing")
      .$if(source !== undefined, (q) => q.where("source", "=", source ?? ""))
      .groupBy("source")
      .execute();
    const cost = Object.fromEntries(remaining.map((r) => [r.source, Number(r.cost)]));
    const etaHours = Math.max(
      (cost.nst ?? 0) / NST_TOKENS_PER_HOUR,
      (cost.nhl ?? 0) / NHL_CALLS_PER_HOUR,
    );

    const pending = await db
      .selectFrom("acq.work_item")
      .select("id")
      .where("source", "=", "nst")
      .where("status", "=", "missing")
      .where("note", "like", `${NST_PENDING_PREFIX}%`)
      .limit(1)
      .executeTakeFirst();

    const failures = await db
      .selectFrom("acq.work_item")
      .select(["source", "dataset", "key", "last_error as lastError"])
      .where("status", "=", "failed")
      .$if(source !== undefined, (q) => q.where("source", "=", source ?? ""))
      .orderBy("updated_at", "desc")
      .limit(50)
      .execute();

    const body: CoverageResponse = {
      rows,
      totals,
      etaHours,
      nstOnHold: pending !== undefined,
      failures,
    };
    return c.json(body);
  });
}
