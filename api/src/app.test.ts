import type { DB } from "@kaelenb/retropuck-db";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import type { CoverageResponse } from "./routes/coverage.ts";
import { createTestDatabase } from "./test-db.ts";

const baseUrl = process.env.DATABASE_URL;

const KEY = "test-admin-key";
const AUTH = { Authorization: `Bearer ${KEY}` };

describe.skipIf(baseUrl === undefined)("api against Postgres", () => {
  let db: Kysely<DB>;
  const app = () => createApp(db, { adminKey: KEY });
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
    const res = await createApp(db).request("/health"); // no key configured, still open
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("coverage returns rows and totals", async () => {
    const res = await app().request("/coverage", { headers: AUTH });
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
    const body = (await (
      await app().request("/coverage?source=nst", { headers: AUTH })
    ).json()) as {
      rows: { source: string }[];
    };
    expect(new Set(body.rows.map((r) => r.source))).toEqual(new Set(["nst"]));
  });

  test("rejects bad source with 400", async () => {
    const res = await app().request("/coverage?source=espn", { headers: AUTH });
    expect(res.status).toBe(400);
  });

  test("returns 304 for matching ETag", async () => {
    const api = app();
    const first = await api.request("/coverage", { headers: AUTH });
    const etag = first.headers.get("etag") ?? "";
    expect(etag).not.toBe("");
    const second = await api.request("/coverage", { headers: { ...AUTH, "If-None-Match": etag } });
    expect(second.status).toBe(304);
  });
  describe("admin key", () => {
    test("every route but /health needs the key", async () => {
      for (const path of ["/coverage", "/acquisition/control", "/auth"]) {
        expect((await app().request(path)).status).toBe(401);
        const wrong = await app().request(path, { headers: { Authorization: "Bearer nope" } });
        expect(wrong.status).toBe(401);
      }
      expect((await app().request("/health")).status).toBe(200);
      expect((await app().request("/auth", { headers: AUTH })).status).toBe(200);
    });

    test("fails closed when no key is configured", async () => {
      const res = await createApp(db).request("/coverage", { headers: AUTH });
      expect(res.status).toBe(503);
    });
  });

  describe("acquisition controls", () => {
    const put = (body: unknown) =>
      app().request("/acquisition/control", {
        method: "PUT",
        headers: { ...AUTH, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const coverage = async () =>
      (await (await app().request("/coverage", { headers: AUTH })).json()) as CoverageResponse;

    test("reads the defaults", async () => {
      const res = await app().request("/acquisition/control", { headers: AUTH });
      expect(await res.json()).toMatchObject({
        paused: false,
        nhlCallsPerHour: 600,
        nstBudgetPct: 100,
        limits: { nhlMaxCallsPerHour: 3600, nstMaxPct: 100 },
      });
      expect(res.headers.get("cache-control")).toBe("no-store");
    });

    test("rejects speeds above the ceilings and unknown fields", async () => {
      expect((await put({ nhlCallsPerHour: 3601 })).status).toBe(400);
      expect((await put({ nstBudgetPct: 101 })).status).toBe(400);
      expect((await put({ surprise: 1 })).status).toBe(400);
    });

    test("pause, speed change and coverage ETA follow the controls", async () => {
      const paused = await put({ paused: true, nhlCallsPerHour: 3600 });
      expect(paused.status).toBe(200);
      expect(await paused.json()).toMatchObject({ paused: true, nhlCallsPerHour: 3600 });
      let cov = await coverage();
      expect(cov.paused).toBe(true);
      expect(cov.etaHours).toBeNull();

      await put({ paused: false, nstBudgetPct: 50 });
      cov = await coverage();
      expect(cov.paused).toBe(false);
      // 10 NST tokens at 900/hour vs 3 NHL calls at 3600/hour: NST is the slower source.
      expect(cov.etaHours).toBeCloseTo(10 / 900);
    });
  });
});
