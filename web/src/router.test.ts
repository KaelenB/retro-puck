import { expect, test } from "vitest";
import { href, parseHash } from "./router";

test("parses parts and query from the hash", () => {
  const r = parseHash("#/teams/10/20232024?type=playoffs");
  expect(r.parts).toEqual(["teams", "10", "20232024"]);
  expect(r.query.get("type")).toBe("playoffs");
  expect(parseHash("").parts).toEqual([]);
});

test("builds hrefs and leaves out empty query values", () => {
  expect(href("players", { q: "mc david" })).toBe("#/players?q=mc+david");
  expect(href("seasons/20232024", { type: undefined })).toBe("#/seasons/20232024");
});
