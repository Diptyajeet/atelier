import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { STATES } from "@atelier/domain";
import { z } from "zod";
import { requireUser, type Actor } from "./actor.ts";
import type { Db } from "./db/index.ts";
import * as t from "./db/schema.ts";
import { AppError, notFound } from "./errors.ts";
import { limit } from "./limit.ts";
import { closeRoomsOf } from "./together.ts";

const line = (max: number, message: string) => z.string().trim().min(1, message).max(max);
export const addressInput = z.object({
  name: line(80, "Enter a name."),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a ten-digit Indian mobile number.")),
  line1: line(120, "Enter the house and street."),
  line2: z.string().trim().max(120).default(""),
  city: line(60, "Enter the city."),
  state: z.string().refine((v) => v in STATES, "Choose the state."),
  pin: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, "A PIN code has six digits."),
});
export type AddressInput = z.output<typeof addressInput>;

export async function addresses(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  return db.select().from(t.address).where(eq(t.address.userId, actor.userId)).orderBy(desc(t.address.createdAt));
}

export async function addAddress(db: Db, actor: Actor, input: AddressInput) {
  requireUser(actor);
  await limit(db, `address:${actor.userId}`, 20, 600);
  const all = await addresses(db, actor);
  const same = all.find((a) => (Object.keys(input) as (keyof AddressInput)[]).every((k) => a[k] === input[k]));
  if (same) return same;
  if (all.length >= 10) throw new AppError("conflict", "You can keep up to ten addresses.");
  const [row] = await db
    .insert(t.address)
    .values({ ...input, userId: actor.userId })
    .returning();
  return row!;
}

export async function removeAddress(db: Db, actor: Actor, id: string) {
  requireUser(actor);
  const [row] = await db
    .delete(t.address)
    .where(and(eq(t.address.id, id), eq(t.address.userId, actor.userId)))
    .returning();
  if (!row) throw notFound("address");
}

/** Everything stored about a person, in a form a computer can read. */
export async function exportData(db: Db, actor: Actor) {
  requireUser(actor);
  await limit(db, `export:${actor.userId}`, 5, 3600);
  const id = actor.userId;
  const [profile] = await db
    .select({ name: t.user.name, email: t.user.email, createdAt: t.user.createdAt })
    .from(t.user)
    .where(eq(t.user.id, id));
  const designs = await db.select().from(t.design).where(eq(t.design.ownerId, id));
  const designIds = designs.map((d) => d.id);
  const orders = await db.select().from(t.order).where(eq(t.order.userId, id));
  const orderIds = orders.map((o) => o.id);
  return {
    exportedAt: new Date().toISOString(),
    profile,
    signIn: {
      sessions: await db
        .select({
          createdAt: t.session.createdAt,
          expiresAt: t.session.expiresAt,
          ipAddress: t.session.ipAddress,
          userAgent: t.session.userAgent,
        })
        .from(t.session)
        .where(eq(t.session.userId, id)),
      passkeys: await db
        .select({ name: t.passkey.name, createdAt: t.passkey.createdAt })
        .from(t.passkey)
        .where(eq(t.passkey.userId, id)),
      providers: await db
        .select({ provider: t.account.providerId, createdAt: t.account.createdAt })
        .from(t.account)
        .where(eq(t.account.userId, id)),
    },
    addresses: await addresses(db, actor),
    designs: designs.map(({ ownerId: _o, guest: _g, ...d }) => d),
    designRevisions: designIds.length
      ? await db.select().from(t.designRevision).where(inArray(t.designRevision.designId, designIds))
      : [],
    pictures: designIds.length
      ? await db
          .select({ designId: t.asset.designId, file: t.asset.file, createdAt: t.asset.createdAt })
          .from(t.asset)
          .where(inArray(t.asset.designId, designIds))
      : [],
    orders: orders.map(({ guest: _g, idempotencyKey: _i, requestHash: _r, ...o }) => o),
    orderEvents: orderIds.length
      ? await db.select().from(t.orderEvent).where(inArray(t.orderEvent.orderId, orderIds))
      : [],
  };
}

/**
 * Deletes the account with its designs, pictures, addresses and sign-in data.
 * Orders stay for the books, with every personal detail removed. Returns the
 * pictures that have to be deleted from storage.
 */
export async function deleteAccount(db: Db, actor: Actor): Promise<string[]> {
  requireUser(actor);
  const id = actor.userId;
  return db.transaction(async (tx) => {
    const [me] = await tx.select().from(t.user).where(eq(t.user.id, id)).for("update");
    if (!me) throw notFound("account");
    if (me.role === "owner") {
      const owners = await tx.select({ id: t.user.id }).from(t.user).where(eq(t.user.role, "owner"));
      if (owners.length < 2)
        throw new AppError("conflict", "You are the only owner of the workshop. Make someone else an owner first.");
    }
    const [open] = await tx
      .select({ id: t.order.id })
      .from(t.order)
      .where(and(eq(t.order.userId, id), notInArray(t.order.state, ["delivered", "expired", "cancelled", "refunded"])))
      .limit(1);
    if (open)
      throw new AppError(
        "conflict",
        "An order is still open. Cancel it or wait until it is delivered, then delete the account.",
      );
    const files = await tx
      .select({ file: t.asset.file })
      .from(t.asset)
      .innerJoin(t.design, eq(t.design.id, t.asset.designId))
      .where(eq(t.design.ownerId, id));
    await tx
      .update(t.order)
      .set({
        userId: null,
        email: "removed",
        address: sql`jsonb_build_object('state', ${t.order.address}->>'state')`,
        selection: sql`${t.order.selection} || '{"engraving":""}'::jsonb`,
        lines: sql`(select coalesce(jsonb_agg(case when l->>'id' = 'engraving' then l - 'detail' else l end), '[]'::jsonb) from jsonb_array_elements(${t.order.lines}) l)`,
      })
      .where(eq(t.order.userId, id));
    const designs = await tx.select({ id: t.design.id }).from(t.design).where(eq(t.design.ownerId, id));
    await closeRoomsOf(
      tx,
      designs.map((d) => d.id),
    );
    await tx.delete(t.verification).where(eq(t.verification.identifier, me.email));
    await tx.delete(t.user).where(eq(t.user.id, id));
    return files.flatMap((f) => (f.file ? [f.file] : []));
  });
}
