import { sql } from "drizzle-orm";
import type { Db } from "./db/index.ts";
import * as t from "./db/schema.ts";
import { AppError } from "./errors.ts";

/** Counts in one statement, so parallel requests cannot slip through together. */
export async function limit(db: Db, key: string, max: number, seconds: number) {
  const reset = new Date(Date.now() + seconds * 1000);
  const [row] = await db
    .insert(t.rateLimit)
    .values({ key, count: 1, resetAt: reset })
    .onConflictDoUpdate({
      target: t.rateLimit.key,
      set: {
        count: sql`case when ${t.rateLimit.resetAt} < now() then 1 else ${t.rateLimit.count} + 1 end`,
        resetAt: sql`case when ${t.rateLimit.resetAt} < now() then excluded.reset_at else ${t.rateLimit.resetAt} end`,
      },
    })
    .returning();
  if (row!.count > max) throw new AppError("too_many", "Too many tries in a short time. Wait a little and try again.");
}
