import { and, eq, lt } from "drizzle-orm";
import { nextStage, type OrderState } from "@atelier/domain";
import type { Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { AppError, notFound } from "../errors.ts";
import { enqueue } from "../outbox.ts";
import { giveCouponBack, lockOrder, record, refundPaid, settleParts, type OrderRow } from "./events.ts";
import { isMyOrder } from "./place.ts";

/** Ends an unpaid order whose time is over. Does nothing when it was paid or is not due yet. */
export async function expireOrder(db: Db, id: string, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (order?.state !== "pending") return false;
    const [due] = await tx
      .select({ slot: t.reservation.slot })
      .from(t.reservation)
      .where(and(eq(t.reservation.orderId, id), eq(t.reservation.status, "held"), lt(t.reservation.expiresAt, now)))
      .limit(1);
    if (!due) return false;
    await settleParts(tx, id, "released");
    await giveCouponBack(tx, order);
    await record(tx, order, { type: "expired" }, "clock");
    await enqueue(tx, "mail", { order: id, kind: "expired" });
    return true;
  });
}

/** Moves an order one stage on. `to` guards against moving twice when a message is repeated. */
export async function advance(
  db: Db,
  id: string,
  to: OrderState,
  actor: string,
  also?: (tx: Db, order: OrderRow) => Promise<void>,
) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!order) throw notFound("order");
    if (nextStage(order.state as OrderState) !== to)
      throw new AppError("conflict", "The order is in another stage by now. Reload to see it.");
    if (to === "parts") await settleParts(tx, id, "used");
    const moved = await record(tx, order, { type: "advanced", to }, actor);
    if (to === "shipped" || to === "delivered") await enqueue(tx, "mail", { order: id, kind: to });
    await also?.(tx, moved);
    return moved;
  });
}

export async function cancel(
  db: Db,
  id: string,
  reason: string,
  actor: string,
  also?: (tx: Db, order: OrderRow) => Promise<void>,
) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!order) throw notFound("order");
    const cancelled = await record(tx, order, { type: "cancelled", reason }, actor);
    await settleParts(tx, id, "released");
    await giveCouponBack(tx, order);
    if (!(await refundPaid(tx, id))) await enqueue(tx, "mail", { order: id, kind: "cancelled" });
    await also?.(tx, cancelled);
    return cancelled;
  });
}

/** Customers can cancel until the workshop has started on their watch. */
export async function cancelMine(db: Db, actor: Actor, slug: string) {
  const [order] = await db.select().from(t.order).where(eq(t.order.slug, slug));
  if (!order || !isMyOrder(actor, order)) throw notFound("order");
  if (!["pending", "paid", "parts"].includes(order.state))
    throw new AppError("conflict", "The workshop has already started on this watch, so it cannot be cancelled here.");
  await cancel(db, order.id, "Cancelled by the customer", "customer");
}
