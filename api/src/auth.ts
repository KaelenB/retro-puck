import { createHash, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";

/** Routes anyone may call: the deploy smoke test and nginx use /health, which returns only
 * {"ok": true}. */
const PUBLIC_PATHS = new Set(["/health"]);

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time check of an `Authorization: Bearer <key>` header. */
export function bearerMatches(header: string | undefined, key: string): boolean {
  const given = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  return given !== "" && timingSafeEqual(digest(given), digest(key));
}

/** Every route except PUBLIC_PATHS needs the admin key (RETRO_PUCK_ADMIN_KEY). With no key
 * configured the API fails closed: 503 for everything but /health. */
export function requireAdminKey(adminKey: string | undefined): MiddlewareHandler {
  return async (c, next) => {
    if (PUBLIC_PATHS.has(c.req.path)) return next();
    c.header("Cache-Control", "no-store");
    if (adminKey === undefined || adminKey === "") {
      return c.json({ error: "the API is locked: RETRO_PUCK_ADMIN_KEY is not set" }, 503);
    }
    if (!bearerMatches(c.req.header("Authorization"), adminKey)) {
      return c.json({ error: "wrong or missing admin key" }, 401);
    }
    return next();
  };
}
