import { and, asc, eq, sql } from "drizzle-orm";
import { requireAction, type Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { AppError, notFound } from "../errors.ts";
import { audit } from "./audit.ts";

export async function stockList(db: Db, actor: Actor) {
  requireAction(actor, "workshop.view");
  return db.select().from(t.stockItem).orderBy(asc(t.stockItem.slot), asc(t.stockItem.option));
}

/** Changes a count by a difference, so two people counting at once both have an effect. */
export async function adjustStock(
  db: Db,
  actor: Actor,
  input: { slot: string; option: string; change: number; lowAt?: number; reason: string },
) {
  requireAction(actor, "stock.adjust");
  return db.transaction(async (tx) => {
    const at = and(eq(t.stockItem.slot, input.slot), eq(t.stockItem.option, input.option));
    const [before] = await tx.select().from(t.stockItem).where(at).for("update");
    if (!before) throw notFound("part");
    if (before.onHand + input.change < before.reserved)
      throw new AppError("conflict", `${before.reserved} are promised to orders, so the count cannot go below that.`);
    const [row] = await tx
      .update(t.stockItem)
      .set({
        onHand: sql`${t.stockItem.onHand} + ${input.change}`,
        lowAt: input.lowAt ?? before.lowAt,
        updatedAt: new Date(),
      })
      .where(at)
      .returning();
    await audit(tx, actor, "stock.adjust", `${input.slot}/${input.option}`, {
      from: before.onHand,
      to: row!.onHand,
      ...(input.lowAt !== undefined && input.lowAt !== before.lowAt ? { lowAt: input.lowAt } : {}),
      reason: input.reason,
    });
    return row!;
  });
}
