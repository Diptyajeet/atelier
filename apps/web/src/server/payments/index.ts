import type { Db } from "../db/index.ts";
import { env } from "../env.ts";
import { razorpay } from "./razorpay.ts";
import { simulator } from "./simulator.ts";
import type { PaymentProvider } from "./types.ts";

export function providerById(db: Db, id: string): PaymentProvider | null {
  if (id === "simulator") return simulator(db);
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = env();
  if (id === "razorpay" && RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET && RAZORPAY_WEBHOOK_SECRET)
    return razorpay({ id: RAZORPAY_KEY_ID, secret: RAZORPAY_KEY_SECRET, webhook: RAZORPAY_WEBHOOK_SECRET });
  return null;
}
/** Providers a visitor can choose from. The simulator always comes first. */
export const providers = (db: Db) => ["simulator", "razorpay"].flatMap((id) => providerById(db, id) ?? []);
