import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { decide } from "./publish.ts";

let work = "";
let root = "";
let published = "";

const snapshot = { "nhl.team": { team_id: { type: "integer", nullable: false } } };

beforeEach(async () => {
  work = await mkdtemp(path.join(tmpdir(), "publish-test-"));
  root = path.join(work, "root");
  published = path.join(work, "package");
  await mkdir(path.join(root, "dist"), { recursive: true });
  await writeFile(path.join(root, "dist", "index.d.ts"), "export type A = 1;\n");
  await writeFile(path.join(root, "schema-snapshot.json"), JSON.stringify(snapshot));
  await cp(root, published, { recursive: true });
  await writeFile(path.join(published, "package.json"), JSON.stringify({ version: "0.3.1" }));
});

afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

test("first publish", async () => {
  expect(await decide(root, null)).toBe("0.1.0");
});

test("nothing changed", async () => {
  expect(await decide(root, published)).toBeNull();
});

test("dist changed, columns did not", async () => {
  await writeFile(path.join(root, "dist", "index.d.ts"), "export type A = 2;\n");
  expect(await decide(root, published)).toBe("0.4.0");
});

test("column dropped", async () => {
  await writeFile(path.join(root, "schema-snapshot.json"), JSON.stringify({ "nhl.team": {} }));
  expect(await decide(root, published)).toBe("1.0.0");
  expect(await readFile(path.join(published, "package.json"), "utf8")).toContain("0.3.1");
});
