import pg from "pg";

/** Column shape per table, keyed "schema.table" then column name. */
export type Snapshot = Record<string, Record<string, { type: string; nullable: boolean }>>;

export const SCHEMAS = ["raw", "nhl", "nst", "xref", "coverage"] as const;

export const DEFAULT_DATABASE_URL =
  "postgresql+psycopg://retropuck:retropuck@localhost:5432/retropuck";

/** Turn the data layer's SQLAlchemy URL (postgresql+psycopg://) into a libpq URL. */
export function toPgUrl(url: string): string {
  return url.replace(/^postgresql\+\w+:\/\//, "postgresql://");
}

function sortKeys<T>(obj: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

interface ColumnRow {
  schema: string;
  table: string;
  column: string;
  type: string;
  nullable: boolean;
}

/** Read every non-partition table and view column in SCHEMAS, sorted for stable output. */
export async function readSnapshot(databaseUrl: string): Promise<Snapshot> {
  const client = new pg.Client({ connectionString: toPgUrl(databaseUrl) });
  await client.connect();
  try {
    const { rows } = await client.query<ColumnRow>(
      `SELECT n.nspname AS schema, c.relname AS table, a.attname AS column,
              format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable
         FROM pg_attribute a
         JOIN pg_class c ON c.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = ANY($1)
          AND c.relkind IN ('r', 'p', 'v', 'm')
          AND NOT c.relispartition
          AND a.attnum > 0 AND NOT a.attisdropped`,
      [SCHEMAS],
    );
    const snap: Snapshot = {};
    for (const r of rows) {
      (snap[`${r.schema}.${r.table}`] ??= {})[r.column] = { type: r.type, nullable: r.nullable };
    }
    return sortKeys(Object.fromEntries(Object.entries(snap).map(([k, v]) => [k, sortKeys(v)])));
  } finally {
    await client.end();
  }
}

/** The Alembic head the database is at. */
export async function readAlembicRevision(databaseUrl: string): Promise<string> {
  const client = new pg.Client({ connectionString: toPgUrl(databaseUrl) });
  await client.connect();
  try {
    const { rows } = await client.query<{ version_num: string }>(
      "SELECT version_num FROM alembic_version",
    );
    const rev = rows[0]?.version_num;
    if (rev === undefined) throw new Error("alembic_version is empty; run alembic upgrade head");
    return rev;
  } finally {
    await client.end();
  }
}
