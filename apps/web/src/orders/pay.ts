"use client";

import type { PayAction } from "@/server/payments/types";

interface RazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  handler: () => void;
  modal: { ondismiss: () => void };
}

/** Sends the visitor to the place where the payment happens, and on to the order. */
export async function goPay(action: PayAction | null, slug: string) {
  const order = `/order/${slug}`;
  if (action?.kind === "redirect") return window.location.assign(action.url);
  if (action?.kind === "razorpay") {
    const global = window as unknown as { Razorpay?: new (o: RazorpayOptions) => { open(): void } };
    await new Promise<void>((done) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = script.onerror = () => done();
      document.head.append(script);
    });
    if (global.Razorpay) {
      const leave = () => window.location.assign(order);
      new global.Razorpay({
        key: action.key,
        order_id: action.order,
        amount: action.amount,
        currency: "INR",
        name: "Atelier (demo)",
        description: "Test mode. Nothing is charged.",
        // The page only trusts the signed message to the server, not this callback.
        handler: leave,
        modal: { ondismiss: leave },
      }).open();
      return;
    }
  }
  window.location.assign(order);
}
