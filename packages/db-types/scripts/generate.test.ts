import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { generate } from "./generate.ts";
import { readSnapshot, toPgUrl } from "./snapshot.ts";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.resolve(pkgRoot, "../../data");
const baseUrl = process.env.DATABASE_URL;

async function admin(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: toPgUrl(baseUrl ?? "") });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function listFiles(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      const full = path.join(entry.parentPath, entry.name);
      out[path.relative(dir, full)] = await readFile(full, "utf8");
    }
  }
  return out;
}

// Needs Postgres and uv. Runs in the types-fresh CI job; skipped when DATABASE_URL is unset.
describe.skipIf(baseUrl === undefined)("generate against a migrated database", () => {
  const dbName = `retropuck_types_${String(process.pid)}`;
  let url = "";
  let work = "";

  async function prepareRoot(name: string): Promise<string> {
    const root = path.join(work, name);
    await mkdir(root, { recursive: true });
    await copyFile(path.join(pkgRoot, "package.json"), path.join(root, "package.json"));
    execFileSync("uv", ["run", "retropuck", "export-schemas", path.join(root, ".schemas")], {
      cwd: dataDir,
      stdio: "ignore",
    });
    return root;
  }

  beforeAll(async () => {
    const parsed = new URL(toPgUrl(baseUrl ?? ""));
    parsed.pathname = `/${dbName}`;
    url = parsed.toString();
    await admin(`DROP DATABASE IF EXISTS "${dbName}"`);
    await admin(`CREATE DATABASE "${dbName}"`);
    const env = {
      ...process.env,
      DATABASE_URL: url.replace(/^postgresql:/, "postgresql+psycopg:"),
    };
    execFileSync("uv", ["run", "alembic", "upgrade", "head"], {
      cwd: dataDir,
      env,
      stdio: "ignore",
    });
    execFileSync(
      "uv",
      [
        "run",
        "python",
        "-c",
        "from sqlalchemy import create_engine\n" +
          "from retropuck.db.partitions import ensure_season_partitions\n" +
          "from retropuck.settings import database_url\n" +
          "with create_engine(database_url()).begin() as c:\n" +
          "    ensure_season_partitions(c, 20232024)\n" +
          "    ensure_season_partitions(c, 20242025)\n",
      ],
      { cwd: dataDir, env, stdio: "inherit" },
    );
    work = await mkdtemp(path.join(tmpdir(), "db-types-"));
  }, 120_000);

  afterAll(async () => {
    if (work) await rm(work, { recursive: true, force: true });
    await admin(`DROP DATABASE IF EXISTS "${dbName}"`);
  });

  test("excludes partition children", async () => {
    const snap = await readSnapshot(url);
    expect(Object.keys(snap)).toContain("nhl.play_event");
    expect(Object.keys(snap)).toContain("nhl.shift");
    expect(Object.keys(snap).filter((k) => /_\d{8}$/.test(k))).toEqual([]);
  });

  test("output is deterministic and covers every schema", async () => {
    const a = await prepareRoot("a");
    const b = await prepareRoot("b");
    await generate({ databaseUrl: url, rootDir: a });
    await generate({ databaseUrl: url, rootDir: b });
    const filesA = await listFiles(path.join(a, "src"));
    expect(filesA).toEqual(await listFiles(path.join(b, "src")));
    expect(await readFile(path.join(a, "schema-snapshot.json"), "utf8")).toEqual(
      await readFile(path.join(b, "schema-snapshot.json"), "utf8"),
    );

    const db = filesA["db.ts"] ?? "";
    for (const table of [
      "nhl.game",
      "raw.nhl_payload",
      "nst.team_season",
      "xref.team_alias_unmatched",
      "coverage.season_coverage",
    ]) {
      expect(db).toContain(`"${table}"`);
    }
    expect(db).not.toMatch(/_\d{8}"/);
  }, 120_000);
});
