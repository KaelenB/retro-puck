import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { sql, type Kysely } from "kysely";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { AssetIndex, AssetKind, MissingAssets } from "./views.ts";

export type { AssetIndex, MissingAsset, MissingAssets } from "./views.ts";

/**
 * Custom images (team logos, player portraits) pushed by a generator or uploaded by hand.
 * Files live outside Postgres in ASSETS_DIR (a Docker volume on the OptiPlex), one file per
 * subject: `<dir>/<kind>/<id>.<ext>`. Contract: docs/design/custom-assets.md.
 */

export const ASSET_KINDS = ["team", "player"] as const satisfies readonly AssetKind[];

/** 1 MiB: fits nginx's default client_max_body_size in front of the API. */
export const MAX_ASSET_BYTES = 1024 * 1024;

const TYPES = {
  png: "image/png",
  webp: "image/webp",
  jpg: "image/jpeg",
  svg: "image/svg+xml",
} as const;
type Ext = keyof typeof TYPES;

/** Images are served with no script, style or network access, in case an SVG carries any. */
const SAFE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "X-Content-Type-Options": "nosniff",
};

const kindParam = z.object({ kind: z.enum(ASSET_KINDS) });
const assetParam = kindParam.extend({ id: z.coerce.number().int().positive() });
const missingQuery = z.object({
  kind: z.enum(ASSET_KINDS).default("team"),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Sniff the real format from the first bytes; the Content-Type header is only a hint. */
export function sniff(bytes: Uint8Array): Ext | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (starts(0xff, 0xd8, 0xff)) return "jpg";
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP")
    return "webp";
  const head = new TextDecoder().decode(bytes.slice(0, 1024)).trimStart();
  if ((head.startsWith("<svg") || head.startsWith("<?xml")) && head.includes("<svg")) return "svg";
  return null;
}

export class AssetStore {
  constructor(private readonly dir: string) {}

  private async files(kind: AssetKind): Promise<string[]> {
    try {
      return await readdir(join(this.dir, kind));
    } catch {
      return [];
    }
  }

  async ids(kind: AssetKind): Promise<number[]> {
    const ids = (await this.files(kind))
      .map((f) => /^(\d+)\.(png|webp|jpg|svg)$/.exec(f)?.[1])
      .filter((x) => x !== undefined)
      .map(Number);
    return [...new Set(ids)].sort((a, b) => a - b);
  }

  async read(kind: AssetKind, id: number): Promise<{ bytes: Buffer; ext: Ext } | null> {
    for (const ext of Object.keys(TYPES) as Ext[]) {
      try {
        return { bytes: await readFile(join(this.dir, kind, `${String(id)}.${ext}`)), ext };
      } catch {
        // try the next format
      }
    }
    return null;
  }

  async remove(kind: AssetKind, id: number): Promise<boolean> {
    let removed = false;
    for (const ext of Object.keys(TYPES) as Ext[]) {
      const path = join(this.dir, kind, `${String(id)}.${ext}`);
      try {
        await rm(path);
        removed = true;
      } catch {
        // not there
      }
    }
    return removed;
  }

  /** Write via a temp file and rename, so a reader never sees half an image. */
  async write(kind: AssetKind, id: number, bytes: Uint8Array, ext: Ext): Promise<void> {
    const folder = join(this.dir, kind);
    await mkdir(folder, { recursive: true });
    const tmp = join(folder, `.${String(id)}.${String(process.pid)}.tmp`);
    await writeFile(tmp, bytes);
    await this.remove(kind, id);
    await rename(tmp, join(folder, `${String(id)}.${ext}`));
  }
}

/** Behind requireAdminKey (see app.ts), like every route but /health. */
export function assetRoutes(db: Kysely<DB>, store: AssetStore) {
  async function missing(
    kind: AssetKind,
    have: number[],
    limit: number,
    offset: number,
  ): Promise<MissingAssets> {
    const skip = have.length === 0 ? [-1] : have;
    if (kind === "team") {
      const rows = await db
        .selectFrom("nhl.team as t")
        .leftJoin("nhl.team_season as ts", "ts.team_id", "t.team_id")
        .select([
          "t.team_id as id",
          "t.full_name as name",
          sql<string | null>`(array_agg(ts.abbrev order by ts.season_id desc))[1]`.as("code"),
          sql<number | null>`min(ts.season_id)`.as("first"),
          sql<number | null>`max(ts.season_id)`.as("last"),
          sql<string>`count(*) over ()`.as("total"),
        ])
        .where(sql<boolean>`t.team_id <> all(${skip})`)
        .groupBy(["t.team_id", "t.full_name"])
        .orderBy(sql`max(ts.season_id) desc nulls last`)
        .orderBy("t.team_id")
        .limit(limit)
        .offset(offset)
        .execute();
      return {
        kind,
        total: Number(rows[0]?.total ?? 0),
        items: rows.map((r) => ({
          id: r.id,
          name: r.name,
          code: r.code,
          firstSeason: r.first,
          lastSeason: r.last,
        })),
      };
    }
    const rows = await db
      .selectFrom("nhl.player as p")
      .select([
        "p.player_id as id",
        sql<string>`p.first_name || ' ' || p.last_name`.as("name"),
        "p.position as code",
        sql<number | null>`(
          select min(season_id) from (
            select season_id from mart.skater_season where player_id = p.player_id
            union all select season_id from mart.goalie_season where player_id = p.player_id
          ) s)`.as("first"),
        sql<number | null>`(
          select max(season_id) from (
            select season_id from mart.skater_season where player_id = p.player_id
            union all select season_id from mart.goalie_season where player_id = p.player_id
          ) s)`.as("last"),
        sql<string>`count(*) over ()`.as("total"),
      ])
      .where(sql<boolean>`p.player_id <> all(${skip})`)
      .orderBy("p.player_id")
      .limit(limit)
      .offset(offset)
      .execute();
    return {
      kind,
      total: Number(rows[0]?.total ?? 0),
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        firstSeason: r.first,
        lastSeason: r.last,
      })),
    };
  }

  return new Hono()
    .get("/", async (c) => {
      const body: AssetIndex = { team: await store.ids("team"), player: await store.ids("player") };
      return c.json(body);
    })
    .get("/missing", zValidator("query", missingQuery), async (c) => {
      const { kind, limit, offset } = c.req.valid("query");
      return c.json(await missing(kind, await store.ids(kind), limit, offset));
    })
    .get("/:kind/:id", zValidator("param", assetParam), async (c) => {
      const { kind, id } = c.req.valid("param");
      const found = await store.read(kind, id);
      if (found === null) return c.json({ error: "no image" }, 404);
      return c.body(new Uint8Array(found.bytes), 200, {
        ...SAFE_HEADERS,
        "Content-Type": TYPES[found.ext],
        "Cache-Control": "private, no-cache",
      });
    })
    .put(
      "/:kind/:id",
      zValidator("param", assetParam),
      bodyLimit({
        maxSize: MAX_ASSET_BYTES,
        onError: (c) => c.json({ error: `image over ${String(MAX_ASSET_BYTES)} bytes` }, 413),
      }),
      async (c) => {
        const { kind, id } = c.req.valid("param");
        const bytes = new Uint8Array(await c.req.arrayBuffer());
        const ext = sniff(bytes);
        if (ext === null) return c.json({ error: "send a PNG, WebP, JPEG or SVG image" }, 415);
        await store.write(kind, id, bytes, ext);
        return c.json({ kind, id, format: ext, bytes: bytes.length }, 201);
      },
    )
    .delete("/:kind/:id", zValidator("param", assetParam), async (c) => {
      const { kind, id } = c.req.valid("param");
      return (await store.remove(kind, id))
        ? c.body(null, 204)
        : c.json({ error: "no image" }, 404);
    });
}
