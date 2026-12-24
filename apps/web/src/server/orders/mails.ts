import { formatPaise } from "@atelier/domain";
import { makeToken } from "@atelier/shared";
import { env } from "../env.ts";
import type { Mail } from "../mail.ts";
import type { Topics } from "../outbox.ts";
import type { OrderRow } from "./events.ts";

export const orderNumber = (n: number) => `AT-${String(1000 + n)}`;

/** Guests have no account to sign in to, so their mail carries a key that only opens this order. */
export async function orderLink(order: OrderRow) {
  const link = new URL(`/order/${order.slug}`, env().SITE_URL);
  if (!order.userId)
    link.searchParams.set("key", await makeToken(env().AUTH_SECRET, "order", { slug: order.slug }, 90 * 24 * 3600));
  return link.toString();
}

export async function orderMail(order: OrderRow, kind: Topics["mail"]["kind"]): Promise<Mail> {
  const number = orderNumber(order.number);
  const link = await orderLink(order);
  const words: Record<typeof kind, [subject: string, ...lines: string[]]> = {
    confirmed: [
      `Order ${number} is paid`,
      `Thank you. The simulated payment of ${formatPaise(order.total)} arrived, and the workshop starts now.`,
      "You can follow every stage here.",
      link,
    ],
    shipped: [`Order ${number} is on its way`, "Your watch passed its tests and left the workshop.", link],
    delivered: [`Order ${number} is delivered`, "Your watch has arrived. We hope you enjoy it.", link],
    expired: [
      `Order ${number} was not paid in time`,
      "The parts we held for you are free again. Nothing was charged. Your design is still there if you want to order again.",
      link,
    ],
    refunded: [
      `Order ${number} is refunded`,
      `The simulated payment of ${formatPaise(order.total)} was sent back.`,
      link,
    ],
    cancelled: [`Order ${number} is cancelled`, "Nothing was charged.", link],
  };
  const [subject, ...lines] = words[kind];
  return { to: order.email, subject, lines, key: `${order.id}-${kind}` };
}
