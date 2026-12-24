import { assign, fromPromise, setup } from "xstate";
import type { PayAction } from "@/server/payments/types";

export interface Refusal {
  message: string;
  /** Messages for single fields. */
  fields?: Record<string, string>;
  reason?: "price" | "stock";
  total?: number;
}
interface Context {
  /** Stays the same while the visitor repeats one checkout, so it can never become two orders. */
  key: string;
  refusal: Refusal | null;
  slug: string | null;
  action: PayAction | null;
}
type Event = { type: "PLACE"; form: unknown; provider: string } | { type: "EDIT" };

/** The steps after "Place order". A failure in the second step continues there, not from the start. */
export const checkoutMachine = setup({
  types: { context: {} as Context, events: {} as Event },
  actors: {
    place: fromPromise<{ slug: string }, { key: string; form: unknown }>(async () => {
      throw new Error("Not provided");
    }),
    pay: fromPromise<PayAction, { slug: string; provider: string }>(async () => {
      throw new Error("Not provided");
    }),
  },
}).createMachine({
  id: "checkout",
  initial: "editing",
  // A function, so that every checkout gets a key of its own.
  context: () => ({ key: crypto.randomUUID(), refusal: null, slug: null, action: null }),
  states: {
    editing: {
      on: {
        PLACE: { target: "placing" },
        // Another basket is another order, so it needs a new key.
        EDIT: { actions: assign(() => ({ key: crypto.randomUUID(), refusal: null })) },
      },
    },
    placing: {
      invoke: {
        src: "place",
        input: ({ context, event }) => ({ key: context.key, form: event.type === "PLACE" ? event.form : null }),
        onDone: { target: "paying", actions: assign(({ event }) => ({ slug: event.output.slug, refusal: null })) },
        onError: { target: "editing", actions: assign(({ event }) => ({ refusal: event.error as Refusal })) },
      },
    },
    paying: {
      invoke: {
        src: "pay",
        input: ({ context }) => ({ slug: context.slug!, provider: "" }),
        onDone: { target: "leaving", actions: assign(({ event }) => ({ action: event.output })) },
        // The order exists. Its own page offers to pay again.
        onError: { target: "leaving", actions: assign({ action: null }) },
      },
    },
    leaving: { type: "final" },
  },
});
