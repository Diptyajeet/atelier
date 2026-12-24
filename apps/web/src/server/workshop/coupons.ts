import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { requireAction, type Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { AppError, notFound } from "../errors.ts";
import { audit } from "./audit.ts";

export const newCoupon = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,20}$/, "Use 3 to 20 letters and digits."),
    kind: z.enum(["percent", "amount"]),
    /** Basis points or paise. */
    value: z.number().int().positive(),
    minimum: z.number().int().min(0).default(0),
    cap: z.number().int().positive().nullable().default(null),
    maxUses: z.number().int().positive().nullable().default(null),
    endsAt: z.coerce.date(),
  })
  .refine((c) => c.kind === "amount" || c.value <= 9000, { message: "At most 90 percent.", path: ["value"] })
  .refine((c) => c.endsAt > new Date(), { message: "The last day must be in the future.", path: ["endsAt"] });

export async function coupons(db: Db, actor: Actor) {
  requireAction(actor, "workshop.view");
  return db.select().from(t.coupon).orderBy(desc(t.coupon.endsAt));
}
export async function addCoupon(db: Db, actor: Actor, input: z.output<typeof newCoupon>) {
  requireAction(actor, "coupon.edit");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(t.coupon)
      .values({ ...input, startsAt: new Date() })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new AppError("conflict", "This code already exists.");
    await audit(tx, actor, "coupon.add", input.code, { kind: input.kind, value: input.value });
  });
}
export async function stopCoupon(db: Db, actor: Actor, code: string) {
  requireAction(actor, "coupon.edit");
  await db.transaction(async (tx) => {
    const [row] = await tx.update(t.coupon).set({ active: false }).where(eq(t.coupon.code, code)).returning();
    if (!row) throw notFound("coupon");
    await audit(tx, actor, "coupon.stop", code);
  });
}
