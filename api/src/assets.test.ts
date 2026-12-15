import type { DB } from "@kaelenb/retropuck-db";
import type { Kysely } from "kysely";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createDb } from "./db.ts";
import {
  etagMatches,
  MAX_ASSET_BYTES,
  sniff,
  type AssetIndex,
  type MissingAssets,
} from "./routes/assets.ts";
import { createTestDatabase } from "./test-db.ts";

const KEY = "test-admin-key";
const AUTH = { Authorization: `Bearer ${KEY}` };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

test("sniff reads the real format, not the file name", () => {
  expect(sniff(PNG)).toBe("png");
  expect(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
  expect(sniff(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  expect(sniff(SVG)).toBe("svg");
  expect(sniff(new TextEncoder().encode("<html><script>"))).toBeNull();
});

test("etagMatches accepts lists, weak tags and *", () => {
  expect(etagMatches(undefined, '"a"')).toBe(false);
  expect(etagMatches('"b", W/"a"', '"a"')).toBe(true);
  expect(etagMatches("*", '"a"')).toBe(true);
  expect(etagMatches('"b"', '"a"')).toBe(false);
});

describe("asset store routes", () => {
  let dir: string;
  // These routes never touch Postgres; the pool never connects.
  const idle = createDb("postgresql://nobody@localhost:1/none");
  const app = () => createApp(idle, { adminKey: KEY, assetsDir: dir });
  const put = (
    path: string,
    body: Uint8Array<ArrayBuffer>,
    headers: Record<string, string> = AUTH,
  ) =>
    app().request(path, {
      method: "PUT",
      body,
      headers: { ...headers, "Content-Type": "image/png" },
    });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "rp-assets-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  afterAll(async () => {
    await idle.destroy();
  });

  test("upload needs the admin key", async () => {
    expect((await put("/assets/team/22", PNG, {})).status).toBe(401);
  });

  test("upload, list, serve and delete", async () => {
    expect((await put("/assets/team/22", PNG)).status).toBe(201);
    const index = (await (await app().request("/assets", { headers: AUTH })).json()) as AssetIndex;
    expect(index).toMatchObject({ team: [22], player: [] });
    expect(Object.keys(index.versions.team)).toEqual(["22"]);

    const res = await app().request("/assets/team/22", { headers: AUTH });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);

    const del = await app().request("/assets/team/22", { method: "DELETE", headers: AUTH });
    expect(del.status).toBe(204);
    expect((await app().request("/assets/team/22", { headers: AUTH })).status).toBe(404);
  });

  test("versioned image URLs are cached for good; plain ones revalidate with 304s", async () => {
    await put("/assets/team/22", PNG);
    const index = (await (await app().request("/assets", { headers: AUTH })).json()) as AssetIndex;
    const v = index.versions.team["22"] ?? "";
    expect(v).toMatch(/^png-/);

    const plain = await app().request("/assets/team/22", { headers: AUTH });
    expect(plain.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(plain.headers.get("ETag")).toBe(`"${v}"`);
    expect(plain.headers.get("Last-Modified")).not.toBeNull();

    const pinned = await app().request(`/assets/team/22?v=${v}`, { headers: AUTH });
    expect(pinned.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await pinned.arrayBuffer())).toEqual(PNG);

    const again = await app().request("/assets/team/22", {
      headers: { ...AUTH, "If-None-Match": `W/"${v}"` },
    });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe("");
    expect(again.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
  });

  test("replacing an image changes its version, so old URLs stop being immutable", async () => {
    await put("/assets/team/22", PNG);
    const v1 = ((await (await app().request("/assets", { headers: AUTH })).json()) as AssetIndex)
      .versions.team["22"];
    await put("/assets/team/22", SVG);
    const v2 = ((await (await app().request("/assets", { headers: AUTH })).json()) as AssetIndex)
      .versions.team["22"];
    expect(v2).toMatch(/^svg-/);
    expect(v2).not.toBe(v1);

    const stale = await app().request(`/assets/team/22?v=${v1 ?? ""}`, {
      headers: { ...AUTH, "If-None-Match": `"${v1 ?? ""}"` },
    });
    expect(stale.status).toBe(200);
    expect(stale.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(stale.headers.get("Content-Type")).toBe("image/svg+xml");
  });

  test("the index answers 304 until an image changes", async () => {
    const first = await app().request("/assets", { headers: AUTH });
    const etag = first.headers.get("ETag") ?? "";
    expect(first.headers.get("Cache-Control")).toBe("private, no-cache");
    const same = await app().request("/assets", { headers: { ...AUTH, "If-None-Match": etag } });
    expect(same.status).toBe(304);
    await put("/assets/player/8478402", PNG);
    const changed = await app().request("/assets", { headers: { ...AUTH, "If-None-Match": etag } });
    expect(changed.status).toBe(200);
    expect(((await changed.json()) as AssetIndex).player).toEqual([8478402]);
  });

  test("cached responses still need the admin key", async () => {
    await put("/assets/team/22", PNG);
    const res = await app().request("/assets/team/22", { headers: { "If-None-Match": "*" } });
    expect(res.status).toBe(401);
  });

  test("a new format replaces the old file", async () => {
    await put("/assets/player/8478402", PNG);
    await put("/assets/player/8478402", SVG);
    expect(await readdir(join(dir, "player"))).toEqual(["8478402.svg"]);
  });

  test("rejects non-images, oversize bodies and bad ids", async () => {
    expect((await put("/assets/team/22", new TextEncoder().encode("hello"))).status).toBe(415);
    const big = new Uint8Array(MAX_ASSET_BYTES + 1);
    big.set(PNG);
    expect((await put("/assets/team/22", big)).status).toBe(413);
    expect((await put("/assets/team/abc", PNG)).status).toBe(400);
    expect((await put("/assets/coach/1", PNG)).status).toBe(400);
  });
});

const baseUrl = process.env.DATABASE_URL;

describe.skipIf(baseUrl === undefined)("missing assets against Postgres", () => {
  let db: Kysely<DB>;
  let dir: string;
  let drop: () => Promise<void> = () => Promise.resolve();

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "rp-assets-"));
    const t = await createTestDatabase(baseUrl ?? "");
    drop = t.drop;
    db = createDb(t.url);
    await db
      .insertInto("nhl.team")
      .values([
        { team_id: 10, full_name: "Toronto Maple Leafs" },
        { team_id: 22, full_name: "Edmonton Oilers" },
      ])
      .execute();
    await db.insertInto("nhl.season").values({ season_id: 20232024 }).execute();
    await db
      .insertInto("nhl.team_season")
      .values({ team_id: 22, season_id: 20232024, abbrev: "EDM" })
      .execute();
  }, 120_000);

  afterAll(async () => {
    await db.destroy();
    await drop();
    await rm(dir, { recursive: true, force: true });
  });

  test("lists teams without an image, with their tri-code", async () => {
    const app = createApp(db, { adminKey: KEY, assetsDir: dir });
    const before = (await (
      await app.request("/assets/missing?kind=team", { headers: AUTH })
    ).json()) as MissingAssets;
    expect(before.total).toBe(2);
    expect(before.items[0]).toMatchObject({ id: 22, name: "Edmonton Oilers", code: "EDM" });

    await app.request("/assets/team/22", { method: "PUT", body: PNG, headers: AUTH });
    const after = (await (
      await app.request("/assets/missing?kind=team", { headers: AUTH })
    ).json()) as MissingAssets;
    expect(after.items.map((i) => i.id)).toEqual([10]);
  });
});
