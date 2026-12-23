import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import type { Kysely } from "kysely";
import { requireAdminKey } from "./auth.ts";
import { analyticsRoutes } from "./routes/analytics.ts";
import { AssetStore, assetRoutes } from "./routes/assets.ts";
import { controlRoutes } from "./routes/control.ts";
import { coverageRoutes } from "./routes/coverage.ts";
import { gameRoutes } from "./routes/games.ts";
import { leaderRoutes } from "./routes/leaders.ts";
import { playerRoutes } from "./routes/players.ts";
import { seasonRoutes } from "./routes/seasons.ts";
import { standingsRoutes } from "./routes/standings.ts";
import { teamRoutes } from "./routes/teams.ts";

export interface AppOptions {
  /** RETRO_PUCK_ADMIN_KEY: required as a bearer token on every route but /health. */
  adminKey?: string;
  /** ASSETS_DIR: where custom team logos and player portraits are stored. */
  assetsDir?: string;
}

export function createApp(db: Kysely<DB>, options: AppOptions = {}) {
  return new Hono()
    .use("*", requireAdminKey(options.adminKey))
    .get("/health", (c) => c.json({ ok: true }))
    .get("/auth", (c) => c.json({ ok: true }))
    .route("/coverage", coverageRoutes(db))
    .route("/acquisition/control", controlRoutes(db))
    .route("/seasons", seasonRoutes(db))
    .route("/standings", standingsRoutes(db))
    .route("/teams", teamRoutes(db))
    .route("/players", playerRoutes(db))
    .route("/games", gameRoutes(db))
    .route("/leaders", leaderRoutes(db))
    .route("/analytics", analyticsRoutes(db))
    .route("/assets", assetRoutes(db, new AssetStore(options.assetsDir ?? "assets")));
}
