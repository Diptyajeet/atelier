import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  addWorkingDays,
  applyCoupon,
  DELIVERY,
  findOption,
  quote,
  SELLER_STATE,
  SLOT_NAMES,
  SLOTS,
  totals,
  type Catalog,
  type DeliveryId,
  type Design,
  type SlotId,
} from "@atelier/domain";
import { z } from "zod";
import { addressInput } from "../account.ts";
import { randomSlug, type Actor } from "../actor.ts";
import { currentCatalog } from "../catalog.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { mustBeValid, selectionInput } from "../designs.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../errors.ts";
import { limit } from "../limit.ts";
import { enqueue } from "../outbox.ts";
import { providerById } from "../payments/index.ts";
import type { PayAction } from "../payments/types.ts";
import { holdParts, lockOrder, record } from "./events.ts";

const code = z.string().trim().toUpperCase().max(30);
const pickup = addressInput.pick({ name: true, phone: true });
const basket = z.object({ selection: selectionInput, coupon: code.optional() });
const place = basket.extend({
  /** Made once for each checkout. Sending it again returns the same order. */
  key: z.uuid(),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter an email address, such as name@example.com.")),
  /** What the visitor saw. When it differs, they are asked again instead of charged. */
  expectedTotal: z.number().int(),
});
export const couponInput = basket.extend({ coupon: code });
export const placeInput = z.discriminatedUnion("delivery", [
  place.extend({ delivery: z.literal("collect"), address: pickup }),
  place.extend({ delivery: z.enum(["standard", "express"]), address: addressInput }),
]);
export type PlaceInput = z.output<typeof placeInput>;

async function couponFor(db: Db, wanted: string | undefined, goods: number) {
  if (!wanted) return 0;
  const [row] = await db.select().from(t.coupon).where(eq(t.coupon.code, wanted));
  const result = applyCoupon(
    row ? { ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() } : null,
    goods,
    new Date(),
  );
  if (!result.ok) throw new AppError("invalid", result.reason, { field: "coupon" });
  return result.discount;
}

export async function checkCoupon(db: Db, actor: Actor, input: z.output<typeof couponInput>) {
  // Slow enough that codes cannot be guessed.
  await limit(db, `coupon:${actor.userId ?? actor.guest ?? "none"}`, 15, 60);
  const catalog = await currentCatalog(db);
  const selection = input.selection as Design;
  mustBeValid(selection, catalog);
  return { code: input.coupon, discount: await couponFor(db, input.coupon, quote(selection, catalog).total) };
}

async function price(db: Db, catalog: Catalog, input: PlaceInput) {
  const selection = input.selection as Design;
  mustBeValid(selection, catalog);
  const watch = quote(selection, catalog);
  const discount = await couponFor(db, input.coupon, watch.total);
  const state = input.delivery === "collect" ? SELLER_STATE : input.address.state;
  return { watch, sums: totals({ goods: watch.total, discount, delivery: input.delivery as DeliveryId, state }) };
}

export const isMyOrder = (actor: Actor, order: { userId: string | null; guest: string | null }) =>
  order.userId ? order.userId === actor.userId : Boolean(order.guest && order.guest === actor.guest);

/** Takes an order: checks everything again, holds the parts, and writes the first event. */
export async function placeOrder(db: Db, actor: Actor, input: PlaceInput): Promise<{ slug: string }> {
  const { key, expectedTotal, ...content } = input;
  const requestHash = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  const earlier = async () => {
    const [row] = await db.select().from(t.order).where(eq(t.order.idempotencyKey, key));
    if (!row) return null;
    if (!isMyOrder(actor, row) || row.requestHash !== requestHash)
      throw new AppError(
        "conflict",
        "This checkout was already used for another order. Reload the page to start a new one.",
      );
    return { slug: row.slug };
  };
  const before = await earlier();
  if (before) return before;

  const who = actor.userId ?? actor.guest;
  if (!who) throw new AppError("invalid", "Cookies are needed to place an order without an account.");
  await limit(db, `order:${who}`, 10, 600);
  const catalog = await currentCatalog(db);
  const selection = input.selection as Design;
  const { watch, sums } = await price(db, catalog, input);
  if (sums.total !== expectedTotal)
    throw new AppError("conflict", "The price changed while you were here. Check the new total and order again.", {
      reason: "price",
      total: sums.total,
    });

  const until = new Date(Date.now() + env().RESERVATION_MINUTES * 60_000);
  const placed = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(t.order)
      .values({
        slug: randomSlug(16),
        idempotencyKey: key,
        requestHash,
        userId: actor.userId,
        guest: actor.userId ? null : actor.guest,
        email: input.email,
        state: "pending",
        selection,
        catalogVersion: catalog.version,
        lines: watch.lines.map(({ id, label, detail, amount }) => ({
          id,
          label,
          ...(detail ? { detail } : {}),
          amount,
        })),
        delivery: input.delivery,
        address: input.address,
        coupon: input.coupon || null,
        goods: sums.goods,
        discount: sums.discount,
        deliveryPrice: sums.delivery,
        total: sums.total,
        taxable: sums.taxable,
        ...sums.tax,
        days: watch.days,
      })
      // A double click arrives twice at the same moment. The second waits here and then finds the first.
      .onConflictDoNothing({ target: t.order.idempotencyKey })
      .returning();
    if (!row) return null;
    const gone = await holdParts(
      tx,
      row.id,
      SLOTS.map((slot) => ({ slot, option: selection[slot] })),
      until,
    );
    if (gone) {
      const slot = gone.slot as SlotId;
      const name = findOption(catalog, slot, gone.option)?.name ?? gone.option;
      throw new AppError(
        "conflict",
        `${name} (${SLOT_NAMES[slot].toLowerCase()}) just sold out. Choose another one in the studio.`,
        {
          reason: "stock",
          slot,
        },
      );
    }
    if (input.coupon) {
      const [used] = await tx
        .update(t.coupon)
        .set({ uses: sql`${t.coupon.uses} + 1` })
        .where(
          and(
            eq(t.coupon.code, input.coupon),
            sql`(${t.coupon.maxUses} is null or ${t.coupon.uses} < ${t.coupon.maxUses})`,
          ),
        )
        .returning();
      if (!used) throw new AppError("conflict", "This code has been used up.", { field: "coupon" });
    }
    await record(tx, row, { type: "placed" }, "customer");
    await enqueue(tx, "order.expire", { order: row.id }, env().RESERVATION_MINUTES * 60 + 1);
    return { slug: row.slug };
  });
  return placed ?? (await earlier())!;
}

/** Starts a payment, or returns the one that is already open. */
export async function startPayment(
  db: Db,
  actor: Actor,
  input: { slug: string; provider: string },
): Promise<PayAction> {
  await limit(db, `pay:${actor.userId ?? actor.guest ?? "none"}`, 20, 600);
  const [order] = await db.select().from(t.order).where(eq(t.order.slug, input.slug));
  if (!order || !isMyOrder(actor, order)) throw notFound("order");
  if (order.state !== "pending") throw new AppError("conflict", "This order is not waiting for a payment.");
  const provider = providerById(db, input.provider);
  if (!provider) throw new AppError("invalid", "This way to pay is not available.");
  const open = async (on: Db) =>
    (
      await on
        .select()
        .from(t.payment)
        .where(
          and(eq(t.payment.orderId, order.id), eq(t.payment.provider, provider.id), eq(t.payment.status, "pending")),
        )
        .orderBy(desc(t.payment.createdAt))
        .limit(1)
    )[0];
  const found = await open(db);
  if (found) return provider.action(found);
  const { reference } = await provider.start({ slug: order.slug, amount: order.total, label: `Order ${order.number}` });
  return db.transaction(async (tx) => {
    // Another tab may have started one in the meantime.
    const now = await lockOrder(tx, order.id);
    if (now?.state !== "pending") throw new AppError("conflict", "This order is not waiting for a payment.");
    const other = await open(tx);
    if (other) return provider.action(other);
    const [row] = await tx
      .insert(t.payment)
      .values({ orderId: order.id, provider: provider.id, reference, status: "pending", amount: order.total })
      .returning();
    return provider.action(row!);
  });
}

/** The day the watch should be ready, counted from the payment. */
export const dueDate = (paid: Date, days: number, delivery: string) =>
  addWorkingDays(paid, days + DELIVERY[delivery as DeliveryId].days);
