import { z } from "zod";

/** `type=regular` (default) or `type=playoffs`, as NHL game types 2 and 3. */
export const gameTypeQuery = z.object({
  type: z
    .enum(["regular", "playoffs"])
    .default("regular")
    .transform((t) => (t === "regular" ? 2 : 3)),
});

export const idParam = z.object({ id: z.coerce.number().int().positive() });

export const seasonIdParam = z.object({
  id: z.coerce.number().int().positive(),
  season: z.coerce
    .number()
    .int()
    .refine((s) => s > 19000000 && s < 30000000, "season id like 20242025"),
});

/** "1917-18" from 19171918. */
export function seasonLabel(seasonId: number): string {
  const start = Math.floor(seasonId / 10000);
  return `${String(start)}-${String(seasonId % 100).padStart(2, "0")}`;
}

/** Saves / shots against, 3 decimals; null without shots. */
export function svPct(saves: number, shots: number): number | null {
  return shots > 0 ? Math.round((1000 * saves) / shots) / 1000 : null;
}

/** Goals against per 60 minutes, 2 decimals; null without ice time. */
export function gaa(goalsAgainst: number, toiSeconds: number | null): number | null {
  return toiSeconds !== null && toiSeconds > 0
    ? Math.round((100 * goalsAgainst * 3600) / toiSeconds) / 100
    : null;
}
