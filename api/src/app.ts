import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import type { Kysely } from "kysely";
import { coverageRoutes } from "./routes/coverage.ts";

export function createApp(db: Kysely<DB>) {
  return new Hono()
    .get("/health", (c) => c.json({ ok: true }))
    .route("/coverage", coverageRoutes(db));
}
