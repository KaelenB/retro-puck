import type { DB } from "@kaelenb/retropuck-db";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";

export const DEFAULT_DATABASE_URL = "postgresql://retropuck:retropuck@localhost:5432/retropuck";

/** Accepts the data layer's SQLAlchemy URL (postgresql+psycopg://) as well as a libpq URL. */
export function toPgUrl(url: string): string {
  return url.replace(/^postgresql\+\w+:\/\//, "postgresql://");
}

export function createDb(url: string): Kysely<DB> {
  return new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: new pg.Pool({ connectionString: toPgUrl(url), max: 10 }),
    }),
  });
}
