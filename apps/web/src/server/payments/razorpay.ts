import { hmac, sameText } from "@atelier/shared";
import { z } from "zod";
import type { PaymentStatus } from "@atelier/domain";
import type { PaymentProvider } from "./types.ts";

const entity = z.object({
  id: z.string(),
  order_id: z.string().nullable(),
  amount: z.number().int(),
  status: z.string(),
});
const message = z.object({
  event: z.string(),
  payload: z.object({ payment: z.object({ entity }).optional() }),
});
const NEWS: Record<string, PaymentStatus> = {
  "payment.captured": "paid",
  "payment.failed": "failed",
  "refund.processed": "refunded",
};

/** Razorpay in test mode. `env.ts` refuses to start with any other kind of key. */
export function razorpay(keys: { id: string; secret: string; webhook: string }): PaymentProvider {
  const call = async (path: string, body?: object, headers: Record<string, string> = {}) => {
    const response = await fetch(`https://api.razorpay.com/v1${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: `Basic ${Buffer.from(`${keys.id}:${keys.secret}`).toString("base64")}`,
        "content-type": "application/json",
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Razorpay answered ${response.status}`);
    return (await response.json()) as unknown;
  };
  const paymentsOf = async (order: string) =>
    z.object({ items: z.array(entity) }).parse(await call(`/orders/${encodeURIComponent(order)}/payments`)).items;

  return {
    id: "razorpay",
    async start({ slug, amount, label }) {
      const order = await call("/orders", { amount, currency: "INR", receipt: slug, notes: { label, demo: "yes" } });
      return { reference: z.object({ id: z.string() }).parse(order).id };
    },
    action: ({ reference, amount }) => ({ kind: "razorpay", key: keys.id, order: reference, amount }),
    async read(raw, headers) {
      if (!sameText(await hmac(keys.webhook, raw), headers.get("x-razorpay-signature") ?? "")) return null;
      const parsed = message.safeParse(JSON.parse(raw));
      const payment = parsed.data?.payload.payment?.entity;
      const status = parsed.data && NEWS[parsed.data.event];
      const event = headers.get("x-razorpay-event-id");
      if (!payment?.order_id || !status || !event) return "skip";
      return { event, type: parsed.data!.event, reference: payment.order_id, status, amount: payment.amount };
    },
    async refund({ id, reference, amount }) {
      const paid = (await paymentsOf(reference)).find((p) => p.status === "captured");
      if (paid) await call(`/payments/${paid.id}/refund`, { amount }, { "x-refund-idempotency": id });
    },
    async status(reference) {
      const all = await paymentsOf(reference);
      const best = all.find((p) => p.status === "refunded") ?? all.find((p) => p.status === "captured") ?? all.at(-1);
      if (!best) return { status: "pending", amount: 0 };
      const status = { refunded: "refunded", captured: "paid", failed: "failed" }[best.status] as
        PaymentStatus | undefined;
      return { status: status ?? "pending", amount: best.amount };
    },
  };
}
