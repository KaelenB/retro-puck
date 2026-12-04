import type { Snapshot } from "./snapshot.ts";

export type BumpKind = "major" | "minor" | "none";

/**
 * Semver impact of a schema change. Readers break on a dropped table or column, a retyped
 * column, or a column that became nullable (T to T | null), so those are major. Added tables,
 * added columns and columns that became NOT NULL are minor. Key order never matters.
 */
export function bumpKind(prev: Snapshot, next: Snapshot): BumpKind {
  let kind: BumpKind = "none";
  for (const [table, prevCols] of Object.entries(prev)) {
    const nextCols = next[table];
    if (nextCols === undefined) return "major";
    for (const [col, before] of Object.entries(prevCols)) {
      const after = nextCols[col];
      if (after === undefined || after.type !== before.type) return "major";
      if (!before.nullable && after.nullable) return "major";
      if (before.nullable && !after.nullable) kind = "minor";
    }
    if (Object.keys(nextCols).some((col) => !(col in prevCols))) kind = "minor";
  }
  if (Object.keys(next).some((table) => !(table in prev))) kind = "minor";
  return kind;
}

/**
 * Version to publish, or null when nothing changed. `outputChanged` covers changes the column
 * snapshot cannot see (source model types, constants); those publish as minor.
 */
export function nextVersion(
  prevVersion: string | null,
  prev: Snapshot | null,
  next: Snapshot,
  outputChanged = false,
): string | null {
  if (prevVersion === null || prev === null) return "0.1.0";
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(prevVersion);
  if (match === null) throw new Error(`unexpected published version ${prevVersion}`);
  const [major, minor] = [Number(match[1]), Number(match[2])];
  let kind = bumpKind(prev, next);
  if (kind === "none" && outputChanged) kind = "minor";
  switch (kind) {
    case "major":
      return `${String(major + 1)}.0.0`;
    case "minor":
      return `${String(major)}.${String(minor + 1)}.0`;
    case "none":
      return null;
  }
}
