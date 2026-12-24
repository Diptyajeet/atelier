import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import {
  can,
  canCancel,
  inProduction,
  nextStage,
  PRODUCTION,
  STATE_NAMES,
  type OrderEvent,
  type OrderState,
} from "@atelier/domain";
import { requireAction, type Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { AppError, notFound } from "../errors.ts";
import { advance, cancel } from "../orders/change.ts";
import { refundPaid } from "../orders/events.ts";
import { orderNumber } from "../orders/mails.ts";
import { audit } from "./audit.ts";

export const BOARD: OrderState[] = ["paid", ...PRODUCTION.map((s) => s.id), "shipped"];

type Row = typeof t.order.$inferSelect;
/** People without the right to see customers do not get the data at all, rather than a hidden field. */
const card = (actor: Actor) => (o: Row) => ({
  id: o.id,
  slug: o.slug,
  number: orderNumber(o.number),
  state: o.state as OrderState,
  next: nextStage(o.state as OrderState),
  selection: o.selection,
  dueOn: o.dueOn,
  demo: o.demo,
  since: o.updatedAt,
  customer: can(actor.role, "customer.view") ? (o.address.name ?? "Removed") : null,
});

export async function board(db: Db, actor: Actor) {
  requireAction(actor, "workshop.view");
  const rows = await db
    .select()
    .from(t.order)
    .where(inArray(t.order.state, BOARD))
    .orderBy(asc(t.order.dueOn), asc(t.order.number))
    .limit(300);
  return rows.map(card(actor));
}
export type BoardCard = Awaited<ReturnType<typeof board>>[number];

export async function orderList(db: Db, actor: Actor, input: { state?: string; before?: number }) {
  requireAction(actor, "workshop.view");
  const rows = await db
    .select()
    .from(t.order)
    .where(
      and(
        input.state ? eq(t.order.state, input.state) : undefined,
        input.before ? lt(t.order.number, input.before) : undefined,
      ),
    )
    .orderBy(desc(t.order.number))
    .limit(41);
  return {
    orders: rows.slice(0, 40).map((o) => ({ ...card(actor)(o), total: o.total, createdAt: o.createdAt })),
    next: rows.length > 40 ? rows[39]!.number : null,
  };
}

export async function orderDetail(db: Db, actor: Actor, slug: string) {
  requireAction(actor, "workshop.view");
  const [o] = await db.select().from(t.order).where(eq(t.order.slug, slug));
  if (!o) throw notFound("order");
  const events = await db
    .select()
    .from(t.orderEvent)
    .where(eq(t.orderEvent.orderId, o.id))
    .orderBy(asc(t.orderEvent.number));
  const payments = await db
    .select()
    .from(t.payment)
    .where(eq(t.payment.orderId, o.id))
    .orderBy(asc(t.payment.createdAt));
  return {
    ...card(actor)(o),
    total: o.total,
    lines: o.lines,
    delivery: o.delivery,
    contact: can(actor.role, "customer.view") ? { email: o.email, address: o.address } : null,
    events: events.map((e) => ({ number: e.number, event: e.body as OrderEvent, actor: e.actor, at: e.createdAt })),
    payments: payments.map((p) => ({ id: p.id, provider: p.provider, status: p.status, amount: p.amount })),
    mayCancel: can(actor.role, "order.cancel") && canCancel(o.state as OrderState),
    mayRefund:
      can(actor.role, "payment.refund") &&
      inProduction(o.state as OrderState) &&
      payments.some((p) => p.status === "paid"),
  };
}

const idOf = async (db: Db, slug: string) => {
  const [o] = await db.select({ id: t.order.id, number: t.order.number }).from(t.order).where(eq(t.order.slug, slug));
  if (!o) throw notFound("order");
  return { id: o.id, name: orderNumber(o.number) };
};

export async function moveOrder(db: Db, actor: Actor, input: { slug: string; to: OrderState }) {
  requireAction(actor, "order.advance");
  const { id, name } = await idOf(db, input.slug);
  await advance(db, id, input.to, actor.name ?? "Workshop", (tx) =>
    audit(tx, actor, "order.advance", name, { to: STATE_NAMES[input.to] }),
  );
}

export async function cancelOrder(db: Db, actor: Actor, input: { slug: string; reason: string }) {
  requireAction(actor, "order.cancel");
  const { id, name } = await idOf(db, input.slug);
  await cancel(db, id, input.reason, actor.name ?? "Workshop", (tx) =>
    audit(tx, actor, "order.cancel", name, { reason: input.reason }),
  );
}

/** Asks the provider for a refund. The order changes when the provider confirms it. */
export async function refundOrder(db: Db, actor: Actor, input: { slug: string; reason: string }) {
  requireAction(actor, "payment.refund");
  const { id, name } = await idOf(db, input.slug);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from "order" where id = ${id} for update`);
    if (!(await refundPaid(tx, id))) throw new AppError("conflict", "There is no payment to refund.");
    await audit(tx, actor, "payment.refund", name, { reason: input.reason });
  });
}
