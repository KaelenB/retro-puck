import type { DB } from "@kaelenb/retropuck-db";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import type { CoverageResponse } from "./routes/coverage.ts";
import { createTestDatabase } from "./test-db.ts";

const baseUrl = process.env.DATABASE_URL;

describe.skipIf(baseUrl === undefined)("api against Postgres", () => {
  let db: Kysely<DB>;
  let drop: () => Promise<void> = () => Promise.resolve();

  beforeAll(async () => {
    const test = await createTestDatabase(baseUrl ?? "");
    drop = test.drop;
    db = createDb(test.url);
    const item = (key: string, status: string, source = "nhl", seasonId = 20242025) => ({
      source,
      dataset: source === "nhl" ? "nhl.game" : "nst.teamtable",
      season_id: seasonId,
      key,
      status,
      cost: source === "nhl" ? 3 : 10,
    });
    await db
      .insertInto("acq.work_item")
      .values([
        item("1", "done"),
        item("2", "done"),
        item("3", "failed"),
        item("4", "missing"),
        { ...item("20242025|2|5v5", "missing", "nst"), note: "NST key pending or rejected" },
        item("20052006|2|5v5", "unavailable", "nst", 20052006),
      ])
      .execute();
  }, 120_000);

  afterAll(async () => {
    await db.destroy();
    await drop();
  });

  test("health ok", async () => {
    const res = await createApp(db).request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("coverage returns rows and totals", async () => {
    const res = await createApp(db).request("/coverage");
    expect(res.status).toBe(200);
    const body = (await res.json()) as CoverageResponse;
    const nhl = body.rows.find((r) => r.source === "nhl");
    expect(nhl).toMatchObject({ expected: 4, done: 2, failed: 1, missing: 1, pct: 50 });
    const old = body.rows.find((r) => r.seasonId === 20052006);
    expect(old).toMatchObject({ unavailable: 1, pct: 0 });
    expect(body.totals).toMatchObject({ expected: 6, done: 2, unavailable: 1, pct: 40 });
    expect(body.nstOnHold).toBe(true);
    expect(body.etaHours).toBeGreaterThan(0);
    expect(body.failures).toHaveLength(1);
    expect(res.headers.get("cache-control")).toContain("max-age=30");
  });

  test("filters by source", async () => {
    const body = (await (await createApp(db).request("/coverage?source=nst")).json()) as {
      rows: { source: string }[];
    };
    expect(new Set(body.rows.map((r) => r.source))).toEqual(new Set(["nst"]));
  });

  test("rejects bad source with 400", async () => {
    const res = await createApp(db).request("/coverage?source=espn");
    expect(res.status).toBe(400);
  });

  test("returns 304 for matching ETag", async () => {
    const app = createApp(db);
    const first = await app.request("/coverage");
    const etag = first.headers.get("etag") ?? "";
    expect(etag).not.toBe("");
    const second = await app.request("/coverage", { headers: { "If-None-Match": etag } });
    expect(second.status).toBe(304);
  });
});
