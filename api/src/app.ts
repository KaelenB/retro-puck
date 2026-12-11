import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import type { Kysely } from "kysely";
import { requireAdminKey } from "./auth.ts";
import { controlRoutes } from "./routes/control.ts";
import { coverageRoutes } from "./routes/coverage.ts";

export interface AppOptions {
  /** RETRO_PUCK_ADMIN_KEY: required as a bearer token on every route but /health. */
  adminKey?: string;
}

export function createApp(db: Kysely<DB>, options: AppOptions = {}) {
  return new Hono()
    .use("*", requireAdminKey(options.adminKey))
    .get("/health", (c) => c.json({ ok: true }))
    .get("/auth", (c) => c.json({ ok: true }))
    .route("/coverage", coverageRoutes(db))
    .route("/acquisition/control", controlRoutes(db));
}
