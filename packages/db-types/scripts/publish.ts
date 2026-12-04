/**
 * Publish @kaelenb/retropuck-db to GitHub Packages when the generated output changed.
 *
 *   node scripts/publish.ts [--dry-run]
 *
 * Run after `make types` and `npm run build`. Compares this package's schema-snapshot.json and
 * dist/ with the latest published version and picks the version with nextVersion().
 */
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nextVersion } from "./bump.ts";
import type { Snapshot } from "./snapshot.ts";

interface PackageJson {
  name: string;
  version: string;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

async function readTree(dir: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      const full = path.join(entry.parentPath, entry.name);
      out.set(path.relative(dir, full), await readFile(full, "utf8"));
    }
  }
  return out;
}

function sameTree(a: Map<string, string>, b: Map<string, string>): boolean {
  return a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
}

/**
 * Version to publish for the package at `root`, given the unpacked previous release at
 * `published` (an extracted tarball's `package/` dir), or null for a first publish.
 */
export async function decide(root: string, published: string | null): Promise<string | null> {
  const next = await readJson<Snapshot>(path.join(root, "schema-snapshot.json"));
  if (published === null) return nextVersion(null, null, next);
  const prevPkg = await readJson<PackageJson>(path.join(published, "package.json"));
  const prev = await readJson<Snapshot>(path.join(published, "schema-snapshot.json"));
  const changed = !sameTree(
    await readTree(path.join(root, "dist")),
    await readTree(path.join(published, "dist")),
  );
  return nextVersion(prevPkg.version, prev, next, changed);
}

/** Download and unpack the latest published release; null when nothing is published yet. */
function fetchLatest(name: string, work: string): string | null {
  let version: string;
  try {
    version = execFileSync("npm", ["view", name, "version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    const stderr = (err as { stderr?: string | Buffer }).stderr;
    if (stderr?.toString().includes("E404")) return null;
    throw err;
  }
  const tarball = execFileSync(
    "npm",
    ["pack", `${name}@${version}`, "--pack-destination", work, "--silent"],
    { encoding: "utf8" },
  ).trim();
  execFileSync("tar", ["-xzf", path.join(work, tarball), "-C", work]);
  return path.join(work, "package");
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const pkgPath = path.join(root, "package.json");
  const pkg = await readJson<PackageJson & Record<string, unknown>>(pkgPath);
  const work = await mkdtemp(path.join(tmpdir(), "db-types-publish-"));
  try {
    const published = fetchLatest(pkg.name, work);
    const version = await decide(root, published);
    if (version === null) {
      console.log("Generated types match the latest release; nothing to publish.");
      return;
    }
    if (dryRun) {
      console.log(`would publish ${pkg.name}@${version}`);
      return;
    }
    await writeFile(pkgPath, JSON.stringify({ ...pkg, version }, null, 2) + "\n");
    execFileSync("npm", ["publish"], { cwd: root, stdio: "inherit" });
    console.log(`published ${pkg.name}@${version}`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
