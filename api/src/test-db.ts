import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { toPgUrl } from "./db.ts";

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data");

async function admin(baseUrl: string, statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: toPgUrl(baseUrl) });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

/** A throwaway database at Alembic head. Needs Postgres (DATABASE_URL) and uv. */
export async function createTestDatabase(
  baseUrl: string,
): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `retropuck_api_${String(process.pid)}_${String(Date.now())}`;
  await admin(baseUrl, `CREATE DATABASE "${name}"`);
  const parsed = new URL(toPgUrl(baseUrl));
  parsed.pathname = `/${name}`;
  const url = parsed.toString();
  execFileSync("uv", ["run", "alembic", "upgrade", "head"], {
    cwd: dataDir,
    env: { ...process.env, DATABASE_URL: url.replace(/^postgresql:/, "postgresql+psycopg:") },
    stdio: "ignore",
  });
  return { url, drop: () => admin(baseUrl, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`) };
}
