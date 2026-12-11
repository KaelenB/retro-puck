import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createDb, DEFAULT_DATABASE_URL } from "./db.ts";

const db = createDb(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
const port = Number(process.env.PORT ?? 8787);

serve(
  {
    fetch: createApp(db, {
      adminKey: process.env.RETRO_PUCK_ADMIN_KEY,
      assetsDir: process.env.ASSETS_DIR,
    }).fetch,
    port,
  },
  (info) => {
    console.log(`retro-puck api listening on http://localhost:${String(info.port)}`);
  },
);
