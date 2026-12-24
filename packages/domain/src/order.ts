import type { SlotId } from "./catalog.ts";

/** Production in order. Each stage says which parts of the watch are finished by its end. */
export const PRODUCTION = [
  {
    id: "parts",
    name: "Parts gathered",
    detail: "Every part is taken from stock and checked against the order.",
    done: [],
  },
  {
    id: "casework",
    name: "Case finished",
    detail: "The case, bezel and back are machined, brushed and polished.",
    done: ["size", "metal", "finish", "bezel", "crystal"],
  },
  {
    id: "dialwork",
    name: "Dial finished",
    detail: "The dial is coloured and finished, and the markers are fixed.",
    done: ["dialColour", "dialTexture", "markers"],
  },
  {
    id: "movement",
    name: "Movement running",
    detail: "The movement is assembled, oiled and regulated.",
    done: ["movement"],
  },
  {
    id: "assembly",
    name: "Assembled",
    detail: "Dial, hands, movement and case come together. The strap is fitted.",
    done: ["hands", "strap", "buckle"],
  },
  {
    id: "testing",
    name: "Tested",
    detail: "The watch runs for several days in different positions and is checked for water.",
    done: [],
  },
] as const satisfies readonly { id: string; name: string; detail: string; done: readonly SlotId[] }[];
export type StageName = (typeof PRODUCTION)[number]["id"];

export const ORDER_STATES = [
  "pending",
  "paid",
  ...PRODUCTION.map((s) => s.id),
  "shipped",
  "delivered",
  "expired",
  "cancelled",
  "refunded",
] as const;
export type OrderState =
  "pending" | "paid" | StageName | "shipped" | "delivered" | "expired" | "cancelled" | "refunded";

export const STATE_NAMES: Record<OrderState, string> = {
  pending: "Waiting for payment",
  paid: "Paid",
  parts: "Parts gathered",
  casework: "Case finished",
  dialwork: "Dial finished",
  movement: "Movement running",
  assembly: "Assembled",
  testing: "Tested",
  shipped: "On its way",
  delivered: "Delivered",
  expired: "Not paid in time",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export type OrderEvent =
  | { type: "placed" }
  | { type: "payment-failed"; reference: string }
  | { type: "paid"; reference: string }
  /** Money arrived after the parts were given to someone else. It is sent back. */
  | { type: "paid-too-late"; reference: string }
  | { type: "expired" }
  | { type: "advanced"; to: OrderState }
  | { type: "cancelled"; reason: string }
  | { type: "refunded"; reference: string; reason: string };

/** The only path through production. */
const LINE: readonly OrderState[] = ["paid", ...PRODUCTION.map((s) => s.id), "shipped", "delivered"];
export const nextStage = (state: OrderState): OrderState | null => {
  const i = LINE.indexOf(state);
  return i === -1 ? null : (LINE[i + 1] ?? null);
};
export const inProduction = (state: OrderState) => LINE.includes(state);
/** How far along an order is: 0 when paid, 1 when delivered. */
export const progress = (state: OrderState) => Math.max(0, LINE.indexOf(state)) / (LINE.length - 1);

/** Orders can be cancelled until the watch leaves the workshop. */
export const canCancel = (state: OrderState) =>
  state === "pending" || (inProduction(state) && LINE.indexOf(state) < LINE.indexOf("shipped"));
export const canRefund = (state: OrderState) => inProduction(state) || state === "cancelled";

/** Returns the next state, or null when the event is not allowed now. */
export function applyEvent(state: OrderState | null, event: OrderEvent): OrderState | null {
  if (event.type === "placed") return state === null ? "pending" : null;
  if (state === null) return null;
  switch (event.type) {
    case "payment-failed":
      return state === "pending" ? "pending" : null;
    case "paid":
      return state === "pending" || state === "expired" ? "paid" : null;
    case "paid-too-late":
      return state === "expired" || state === "cancelled" ? state : null;
    case "expired":
      return state === "pending" ? "expired" : null;
    case "advanced":
      return event.to === nextStage(state) ? event.to : null;
    case "cancelled":
      return canCancel(state) ? "cancelled" : null;
    case "refunded":
      return state === "refunded" ? null : "refunded";
  }
}

/** Adds up a history. Throws if it contains a step that was never allowed. */
export function replay(events: readonly OrderEvent[]): OrderState {
  let state: OrderState | null = null;
  for (const [i, event] of events.entries()) {
    const next = applyEvent(state, event);
    if (next === null) throw new Error(`Event ${i + 1} (${event.type}) is not allowed in state ${state}`);
    state = next;
  }
  if (state === null) throw new Error("An order needs at least one event");
  return state;
}

/** Payment news can arrive in any order. The one that ranks highest wins. */
export const PAYMENT_RANK = { pending: 0, failed: 1, paid: 2, refunded: 3 } as const;
export type PaymentStatus = keyof typeof PAYMENT_RANK;
export const laterPayment = (now: PaymentStatus, news: PaymentStatus): PaymentStatus =>
  PAYMENT_RANK[news] > PAYMENT_RANK[now] ? news : now;

/** Adds working days, skipping Saturday and Sunday. */
export function addWorkingDays(from: Date, days: number): Date {
  const date = new Date(from);
  for (let left = days; left > 0;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() % 6 !== 0) left--;
  }
  return date;
}
