import type { PaymentStatus } from "@atelier/domain";

/** What a provider told us, in the same words for every provider. */
export interface News {
  /** Unique for each message, and the same when the provider repeats it. */
  event: string;
  type: string;
  reference: string;
  status: PaymentStatus;
  amount: number;
}

/** What the browser does next to pay. */
export type PayAction =
  { kind: "redirect"; url: string } | { kind: "razorpay"; key: string; order: string; amount: number };

export interface PaymentProvider {
  id: "simulator" | "razorpay";
  start(order: { slug: string; amount: number; label: string }): Promise<{ reference: string }>;
  action(payment: { reference: string; amount: number }): PayAction;
  /** Checks the signature on the raw body. Returns null when it is wrong, "skip" for messages that do not matter here. */
  read(raw: string, headers: Headers): Promise<News | "skip" | null>;
  /** Safe to repeat. */
  refund(payment: { id: string; reference: string; amount: number }): Promise<void>;
  /** Asks the provider directly, for messages that never arrived. */
  status(reference: string): Promise<{ status: PaymentStatus; amount: number } | null>;
}
