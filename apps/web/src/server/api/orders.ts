import { z } from "zod";
import { cancelMine } from "../orders/change.ts";
import { checkCoupon, couponInput, placeInput, placeOrder, startPayment } from "../orders/place.ts";
import { OUTCOMES, simulate } from "../payments/simulator.ts";
import { base } from "./base.ts";

const slug = z.string().min(3).max(40);

export const orders = {
  coupon: base.input(couponInput).handler(({ context, input }) => checkCoupon(context.db, context.keepGuest(), input)),
  place: base.input(placeInput).handler(({ context, input }) => placeOrder(context.db, context.keepGuest(), input)),
  pay: base
    .input(z.object({ slug, provider: z.enum(["simulator", "razorpay"]) }))
    .handler(({ context, input }) => startPayment(context.db, context.actor, input)),
  cancel: base
    .input(z.object({ slug }))
    .handler(({ context, input }) => cancelMine(context.db, context.actor, input.slug)),
  /** Belongs to the simulator's own page, which plays the part of a bank. */
  simulate: base
    .input(z.object({ reference: z.string().max(60), outcome: z.enum(OUTCOMES) }))
    .handler(({ context, input }) => simulate(context.db, input.reference, input.outcome)),
};
