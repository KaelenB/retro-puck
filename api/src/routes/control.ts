import { zValidator } from "@hono/zod-validator";
import type { DB } from "@kaelenb/retropuck-db";
import { Hono } from "hono";
import type { Kysely } from "kysely";
import { z } from "zod";

/** Matches retropuck.db.tables.NHL_MAX_CALLS_PER_HOUR: the 1 s spacing between nhle.com calls. */
export const NHL_MAX_CALLS_PER_HOUR = 3600;

export interface AcquisitionControl {
  paused: boolean;
  nhlCallsPerHour: number;
  /** Share of NST's token refill the runner may spend; NST's own limit is the ceiling. */
  nstBudgetPct: number;
  updatedAt: string;
  limits: { nhlMaxCallsPerHour: number; nstMaxPct: number };
}

export const controlUpdate = z
  .object({
    paused: z.boolean(),
    nhlCallsPerHour: z.number().int().min(0).max(NHL_MAX_CALLS_PER_HOUR),
    nstBudgetPct: z.number().int().min(0).max(100),
  })
  .partial()
  .strict();

export type ControlUpdate = z.infer<typeof controlUpdate>;

export async function readControl(db: Kysely<DB>) {
  return db
    .selectFrom("acq.control")
    .select(["paused", "nhl_calls_per_hour", "nst_budget_pct", "updated_at"])
    .executeTakeFirst();
}

/** Behind requireAdminKey (see app.ts), like every route but /health. */
export function controlRoutes(db: Kysely<DB>) {
  const view = async (): Promise<AcquisitionControl> => {
    const row = await readControl(db);
    return {
      paused: row?.paused ?? false,
      nhlCallsPerHour: row?.nhl_calls_per_hour ?? 600,
      nstBudgetPct: row?.nst_budget_pct ?? 100,
      updatedAt: (row?.updated_at ?? new Date(0)).toISOString(),
      limits: { nhlMaxCallsPerHour: NHL_MAX_CALLS_PER_HOUR, nstMaxPct: 100 },
    };
  };

  return new Hono()
    .get("/", async (c) => c.json(await view()))
    .put("/", zValidator("json", controlUpdate), async (c) => {
      const body = c.req.valid("json");
      await db
        .updateTable("acq.control")
        .set({
          ...(body.paused !== undefined && { paused: body.paused }),
          ...(body.nhlCallsPerHour !== undefined && { nhl_calls_per_hour: body.nhlCallsPerHour }),
          ...(body.nstBudgetPct !== undefined && { nst_budget_pct: body.nstBudgetPct }),
          updated_at: new Date(),
        })
        .where("id", "=", 1)
        .execute();
      return c.json(await view());
    });
}
