import { and, eq, ne } from "drizzle-orm";
import { laterPayment, SLOTS } from "@atelier/domain";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { enqueue } from "../outbox.ts";
import type { News } from "../payments/types.ts";
import { giveCouponBack, holdParts, lockOrder, record, settleParts } from "./events.ts";
import { dueDate } from "./place.ts";

export type Outcome = "applied" | "duplicate" | "outdated" | "unknown" | "wrong-amount";

/** Undoes part of a transaction without failing the whole. */
class Undo extends Error {}

/**
 * Handles one message from a payment provider. Messages can be repeated and can
 * arrive in any order: each is stored once, and only news that outranks what is
 * already known changes anything.
 */
export async function hearNews(db: Db, provider: string, news: News): Promise<Outcome> {
  return db.transaction(async (tx) => {
    const [first] = await tx
      .insert(t.webhookEvent)
      .values({ provider, id: news.event, type: news.type, body: news, result: "applied" })
      .onConflictDoNothing()
      .returning();
    if (!first) return "duplicate";
    const finish = async (result: Outcome) => {
      if (result !== "applied")
        await tx
          .update(t.webhookEvent)
          .set({ result })
          .where(and(eq(t.webhookEvent.provider, provider), eq(t.webhookEvent.id, news.event)));
      return result;
    };

    const byReference = and(eq(t.payment.provider, provider), eq(t.payment.reference, news.reference));
    const [found] = await tx.select({ orderId: t.payment.orderId }).from(t.payment).where(byReference);
    if (!found) return finish("unknown");
    // The order is locked first, then its payment is read again, so parallel messages take turns.
    let order = (await lockOrder(tx, found.orderId))!;
    const [payment] = await tx.select().from(t.payment).where(byReference);
    if (news.status !== "failed" && news.amount !== payment!.amount) return finish("wrong-amount");
    if (laterPayment(payment!.status, news.status) === payment!.status) return finish("outdated");
    await tx.update(t.payment).set({ status: news.status, updatedAt: new Date() }).where(eq(t.payment.id, payment!.id));

    const { reference } = news;
    if (news.status === "failed" && order.state === "pending") {
      await record(tx, order, { type: "payment-failed", reference }, provider);
    } else if (news.status === "paid") {
      let ours = order.state === "pending";
      if (order.state === "expired") {
        // The time ran out while the money was on its way. If the parts are still there, the order goes on.
        ours = await tx
          .transaction(async (inner) => {
            const parts = SLOTS.map((slot) => ({ slot, option: order.selection[slot] }));
            if (await holdParts(inner, order.id, parts, null)) throw new Undo();
            return true;
          })
          .catch((error: unknown) => {
            if (error instanceof Undo) return false;
            throw error;
          });
      }
      if (ours) {
        await tx.update(t.reservation).set({ expiresAt: null }).where(eq(t.reservation.orderId, order.id));
        order = await record(tx, order, { type: "paid", reference }, provider);
        const due = dueDate(new Date(), order.days, order.delivery).toISOString().slice(0, 10);
        await tx.update(t.order).set({ dueOn: due }).where(eq(t.order.id, order.id));
        await enqueue(tx, "mail", { order: order.id, kind: "confirmed" });
        await enqueue(tx, "production.start", { order: order.id });
      } else {
        // Paid twice, or paid for an order that is over: the money goes back.
        if (order.state === "expired" || order.state === "cancelled")
          await record(tx, order, { type: "paid-too-late", reference }, provider);
        await enqueue(tx, "payment.refund", { payment: payment!.id });
      }
    } else if (news.status === "refunded") {
      const [other] = await tx
        .select({ id: t.payment.id })
        .from(t.payment)
        .where(and(eq(t.payment.orderId, order.id), eq(t.payment.status, "paid"), ne(t.payment.id, payment!.id)));
      if (!other && order.state !== "refunded") {
        // Stock before coupons, as everywhere, so two transactions never wait for each other.
        await settleParts(tx, order.id, "released");
        if (order.state !== "expired" && order.state !== "cancelled") await giveCouponBack(tx, order);
        await record(tx, order, { type: "refunded", reference, reason: "Refunded by the provider" }, provider);
        await enqueue(tx, "mail", { order: order.id, kind: "refunded" });
      }
    }
    return "applied";
  });
}
