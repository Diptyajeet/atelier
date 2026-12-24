import { ORDER_STATES, ROLES, SLOTS, type OrderState } from "@atelier/domain";
import { z } from "zod";
import * as board from "../workshop/board.ts";
import * as catalogue from "../workshop/catalogue.ts";
import * as coupons from "../workshop/coupons.ts";
import { setRole } from "../workshop/people.ts";
import { adjustStock } from "../workshop/stock.ts";
import { reconcile } from "../orders/reconcile.ts";
import { requireAction } from "../actor.ts";
import { base } from "./base.ts";

const slug = z.string().min(3).max(40);
const reason = z.string().trim().min(3, "Say why, in a few words.").max(200);
const stamp = z.string().length(16);

export const workshop = {
  move: base
    .input(z.object({ slug, to: z.enum(ORDER_STATES) }))
    .handler(({ context, input }) =>
      board.moveOrder(context.db, context.actor, input as { slug: string; to: OrderState }),
    ),
  cancel: base
    .input(z.object({ slug, reason }))
    .handler(({ context, input }) => board.cancelOrder(context.db, context.actor, input)),
  refund: base
    .input(z.object({ slug, reason }))
    .handler(({ context, input }) => board.refundOrder(context.db, context.actor, input)),
  adjustStock: base
    .input(
      z.object({
        slot: z.enum(SLOTS),
        option: z.string().max(40),
        change: z.number().int().min(-10_000).max(10_000),
        lowAt: z.number().int().min(0).max(10_000).optional(),
        reason,
      }),
    )
    .handler(({ context, input }) => adjustStock(context.db, context.actor, input)),
  startDraft: base.handler(({ context }) => catalogue.startDraft(context.db, context.actor)),
  saveDraft: base
    .input(z.object({ stamp, catalog: catalogue.draftInput }))
    .handler(({ context, input }) => catalogue.saveDraft(context.db, context.actor, input)),
  publishDraft: base
    .input(z.object({ stamp, note: reason }))
    .handler(({ context, input }) => catalogue.publishDraft(context.db, context.actor, input)),
  dropDraft: base.handler(({ context }) => catalogue.dropDraft(context.db, context.actor)),
  addCoupon: base
    .input(coupons.newCoupon)
    .handler(({ context, input }) => coupons.addCoupon(context.db, context.actor, input)),
  stopCoupon: base
    .input(z.object({ code: z.string().max(30) }))
    .handler(({ context, input }) => coupons.stopCoupon(context.db, context.actor, input.code)),
  setRole: base
    .input(z.object({ email: z.string().trim().toLowerCase().max(200), role: z.enum(ROLES) }))
    .handler(({ context, input }) => setRole(context.db, context.actor, input)),
  /** Compares orders, payments and stock now, instead of waiting for the hourly check. */
  check: base.handler(({ context }) => {
    requireAction(context.actor, "audit.view");
    return reconcile(context.db);
  }),
};
