import { asc, desc, eq, or, and, isNull } from "drizzle-orm";
import { readToken } from "@atelier/shared";
import type { OrderEvent, OrderState } from "@atelier/domain";
import type { Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { env } from "../env.ts";
import { notFound } from "../errors.ts";
import { orderNumber } from "./mails.ts";
import { isMyOrder } from "./place.ts";

export async function readOrder(db: Db, actor: Actor, slug: string, key?: string) {
  const [order] = await db.select().from(t.order).where(eq(t.order.slug, slug));
  const token = key && !order?.userId ? await readToken<{ slug: string }>(env().AUTH_SECRET, "order", key) : null;
  const mine = order && isMyOrder(actor, order);
  if (!order || !(mine || token?.slug === slug)) throw notFound("order");
  const events = await db
    .select()
    .from(t.orderEvent)
    .where(eq(t.orderEvent.orderId, order.id))
    .orderBy(asc(t.orderEvent.number));
  const [held] = await db
    .select({ until: t.reservation.expiresAt })
    .from(t.reservation)
    .where(eq(t.reservation.orderId, order.id))
    .limit(1);
  const [payment] = await db
    .select()
    .from(t.payment)
    .where(eq(t.payment.orderId, order.id))
    .orderBy(desc(t.payment.createdAt))
    .limit(1);
  return {
    slug: order.slug,
    number: orderNumber(order.number),
    /** Someone with only the mail link can look, but not pay or cancel. */
    mine: Boolean(mine),
    state: order.state as OrderState,
    selection: order.selection,
    lines: order.lines,
    delivery: order.delivery,
    address: order.address,
    email: order.email,
    goods: order.goods,
    discount: order.discount,
    coupon: order.coupon,
    deliveryPrice: order.deliveryPrice,
    total: order.total,
    taxable: order.taxable,
    tax: { cgst: order.cgst, sgst: order.sgst, igst: order.igst },
    dueOn: order.dueOn,
    holdUntil: order.state === "pending" ? (held?.until ?? null) : null,
    payment: payment ? { status: payment.status, provider: payment.provider } : null,
    events: events.map((e) => ({ event: e.body as OrderEvent, at: e.createdAt })),
  };
}
export type OrderView = Awaited<ReturnType<typeof readOrder>>;

export async function myOrders(db: Db, actor: Actor) {
  const mine = [
    ...(actor.userId ? [eq(t.order.userId, actor.userId)] : []),
    ...(!actor.userId && actor.guest ? [and(isNull(t.order.userId), eq(t.order.guest, actor.guest))] : []),
  ];
  if (!mine.length) return [];
  const rows = await db
    .select()
    .from(t.order)
    .where(or(...mine))
    .orderBy(desc(t.order.createdAt))
    .limit(50);
  return rows.map((o) => ({
    slug: o.slug,
    number: orderNumber(o.number),
    state: o.state as OrderState,
    total: o.total,
    selection: o.selection,
    createdAt: o.createdAt,
  }));
}
