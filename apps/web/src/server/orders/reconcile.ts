import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { replay, type OrderEvent, type OrderState } from "@atelier/domain";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { providerById } from "../payments/index.ts";
import { expireOrder } from "./change.ts";
import { hearNews } from "./news.ts";
import { orderNumber } from "./mails.ts";

export interface Finding {
  order: string;
  problem: string;
  repaired: boolean;
}

/**
 * Compares orders, payments and stock with each other and with the provider.
 * Lost messages are made up for. Everything else is only reported, for a person.
 */
export async function reconcile(db: Db, now = new Date()): Promise<Finding[]> {
  const found: Finding[] = [];

  // Payments the provider has not told us about for a while: ask.
  const waiting = await db
    .select({ payment: t.payment, number: t.order.number })
    .from(t.payment)
    .innerJoin(t.order, eq(t.order.id, t.payment.orderId))
    .where(and(eq(t.payment.status, "pending"), lt(t.payment.createdAt, new Date(now.getTime() - 60_000))))
    .limit(100);
  for (const { payment, number } of waiting) {
    const real = await providerById(db, payment.provider)?.status(payment.reference);
    if (!real || real.status === "pending") continue;
    const outcome = await hearNews(db, payment.provider, {
      event: `check:${payment.reference}:${real.status}`,
      type: "check",
      reference: payment.reference,
      status: real.status,
      amount: real.amount,
    });
    found.push({
      order: orderNumber(number),
      problem: `The provider says "${real.status}", but the message never arrived`,
      repaired: outcome === "applied",
    });
  }

  // Unpaid orders whose expiry job was lost.
  const late = await db
    .selectDistinct({ id: t.order.id, number: t.order.number })
    .from(t.order)
    .innerJoin(t.reservation, eq(t.reservation.orderId, t.order.id))
    .where(and(eq(t.order.state, "pending"), lt(t.reservation.expiresAt, new Date(now.getTime() - 120_000))))
    .limit(100);
  for (const { id, number } of late)
    if (await expireOrder(db, id, now))
      found.push({
        order: orderNumber(number),
        problem: "Not paid in time, but parts were still held",
        repaired: true,
      });

  const paidFor = sql<number>`(select count(*)::int from payment p where p.order_id = "order"."id" and p.status = 'paid')`;
  const rows = await db
    .select({ number: t.order.number, state: t.order.state, paid: paidFor, demo: t.order.demo })
    .from(t.order)
    .where(
      sql`${t.order.demo} = false and ((${inArray(t.order.state, ["pending", "expired", "refunded"])} and ${paidFor} > 0) or (${sql`${t.order.state} not in ('pending','expired','cancelled','refunded')`} and ${paidFor} <> 1))`,
    )
    .limit(100);
  for (const r of rows)
    found.push({
      order: orderNumber(r.number),
      problem: r.paid
        ? `The order is "${r.state}", but ${r.paid} payment${r.paid > 1 ? "s are" : " is"} still booked`
        : `The order is "${r.state}" without a payment`,
      repaired: false,
    });

  const stock = await db.execute(
    sql`select s.slot, s.option, s.reserved, (select count(*)::int from reservation r where r.slot = s.slot and r.option = s.option and r.status = 'held') as held from stock_item s`,
  );
  for (const s of (stock as unknown as { rows: { slot: string; option: string; reserved: number; held: number }[] })
    .rows)
    if (s.reserved !== s.held)
      found.push({
        order: "Stock",
        problem: `${s.slot}/${s.option} shows ${s.reserved} reserved, but orders hold ${s.held}`,
        repaired: false,
      });
  return found;
}

/** True when the stored state is exactly what the history adds up to. */
export async function historyAgrees(db: Db, order: string): Promise<boolean> {
  const [row] = await db.select({ state: t.order.state }).from(t.order).where(eq(t.order.id, order));
  const events = await db
    .select({ body: t.orderEvent.body })
    .from(t.orderEvent)
    .where(eq(t.orderEvent.orderId, order))
    .orderBy(t.orderEvent.number);
  return (row?.state as OrderState) === replay(events.map((e) => e.body as OrderEvent));
}
