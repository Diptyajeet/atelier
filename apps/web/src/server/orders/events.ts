import { and, eq, inArray, sql } from "drizzle-orm";
import { applyEvent, type OrderEvent, type OrderState } from "@atelier/domain";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { enqueue } from "../outbox.ts";

export type OrderRow = typeof t.order.$inferSelect;

/** Locks an order until the transaction ends. Everything that changes an order starts here. */
export async function lockOrder(tx: Db, id: string): Promise<OrderRow | null> {
  const [row] = await tx.select().from(t.order).where(eq(t.order.id, id)).for("update");
  return row ?? null;
}

/** Adds one event to the history and moves the order to the state it leads to. */
export async function record(tx: Db, order: OrderRow, event: OrderEvent, actor: string): Promise<OrderRow> {
  const from = order.version === 0 ? null : (order.state as OrderState);
  const state = applyEvent(from, event);
  if (state === null)
    throw new AppError("conflict", "The order has already moved on, so this is not possible any more.");
  const number = order.version + 1;
  await tx.insert(t.orderEvent).values({ orderId: order.id, number, type: event.type, body: event, actor });
  const [row] = await tx
    .update(t.order)
    .set({ state, version: number, updatedAt: new Date() })
    .where(eq(t.order.id, order.id))
    .returning();
  return row!;
}

const partsOf = (tx: Db, order: string) =>
  tx
    .select()
    .from(t.reservation)
    .where(and(eq(t.reservation.orderId, order), eq(t.reservation.status, "held")))
    // The same order everywhere, so two transactions never wait for each other in a circle.
    .orderBy(t.reservation.slot, t.reservation.option);

/** Holds one of each part. Fails as a whole when a single one is gone. */
export async function holdParts(tx: Db, order: string, parts: { slot: string; option: string }[], until: Date | null) {
  for (const part of [...parts].sort((a, b) => (a.slot < b.slot ? -1 : a.slot > b.slot ? 1 : 0))) {
    const [held] = await tx
      .update(t.stockItem)
      .set({ reserved: sql`${t.stockItem.reserved} + 1`, updatedAt: new Date() })
      .where(
        and(
          eq(t.stockItem.slot, part.slot),
          eq(t.stockItem.option, part.option),
          sql`${t.stockItem.onHand} - ${t.stockItem.reserved} >= 1`,
        ),
      )
      .returning();
    if (!held) return part;
    await tx
      .insert(t.reservation)
      .values({ orderId: order, slot: part.slot, option: part.option, status: "held", expiresAt: until })
      .onConflictDoUpdate({
        target: [t.reservation.orderId, t.reservation.slot, t.reservation.option],
        set: { status: "held", expiresAt: until },
      });
  }
  return null;
}

/** Gives held parts back, or takes them out of stock when they are built in. */
export async function settleParts(tx: Db, order: string, as: "released" | "used") {
  for (const part of await partsOf(tx, order)) {
    await tx
      .update(t.stockItem)
      .set({
        reserved: sql`${t.stockItem.reserved} - 1`,
        ...(as === "used" ? { onHand: sql`${t.stockItem.onHand} - 1` } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(t.stockItem.slot, part.slot), eq(t.stockItem.option, part.option)));
  }
  await tx
    .update(t.reservation)
    .set({ status: as })
    .where(and(eq(t.reservation.orderId, order), eq(t.reservation.status, "held")));
}

export const giveCouponBack = (tx: Db, order: OrderRow) =>
  order.coupon
    ? tx
        .update(t.coupon)
        .set({ uses: sql`greatest(0, ${t.coupon.uses} - 1)` })
        .where(eq(t.coupon.code, order.coupon))
    : null;

/** Refunds every payment of an order that went through. */
export async function refundPaid(tx: Db, order: string) {
  const paid = await tx
    .select({ id: t.payment.id })
    .from(t.payment)
    .where(and(eq(t.payment.orderId, order), inArray(t.payment.status, ["paid"])));
  for (const { id } of paid) await enqueue(tx, "payment.refund", { payment: id });
  return paid.length;
}
