import { assign, setup } from "xstate";
import {
  check,
  DEFAULT_DESIGN,
  findOption,
  smallestRepair,
  type Catalog,
  type Change,
  type Design,
  type SlotId,
} from "@atelier/domain";

const HISTORY = 60;

/** Where the design on the bench is kept on the server. */
export interface Saved {
  slug: string;
  name: string;
  visibility: "private" | "link" | "public";
  byline: string;
  /** As it was saved last, to know whether something changed since. */
  design: Design;
}

export interface StudioContext {
  catalog: Catalog;
  design: Design;
  past: Design[];
  future: Design[];
  /** A second design kept aside for comparison. */
  other: Design | null;
  saved: Saved | null;
  /** A choice that needs other parts to change first. */
  proposal: { slot: SlotId; option: string; design: Design; changes: Change[]; reasons: string[] } | null;
  /** Said aloud by screen readers and shown briefly. */
  message: string;
}

export type StudioEvent =
  | { type: "CHOOSE"; slot: SlotId; option: string }
  | { type: "ENGRAVE"; text: string }
  | { type: "ACCEPT" }
  | { type: "CANCEL" }
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "KEEP" }
  | { type: "SWAP" }
  | { type: "DROP" }
  /** Replaces the design from outside, such as a saved or shared one. */
  | { type: "LOAD"; design: Design; message?: string; saved?: Saved | null }
  | { type: "SAVED"; saved: Saved | null }
  /** Puts back what this browser remembered, without a step in the history. */
  | { type: "RESTORE"; design: Design; saved?: Saved | null };

const commit = (context: StudioContext, design: Design, message: string): Partial<StudioContext> => ({
  design,
  past: [...context.past, context.design].slice(-HISTORY),
  future: [],
  proposal: null,
  message,
});

export const optionName = (catalog: Catalog, slot: SlotId, id: string) => findOption(catalog, slot, id)?.name ?? id;

export const studioMachine = setup({
  types: {
    context: {} as StudioContext,
    events: {} as StudioEvent,
    input: {} as { catalog: Catalog; design?: Design },
  },
  guards: {
    fits: ({ context, event }) =>
      event.type === "CHOOSE" && check({ ...context.design, [event.slot]: event.option }, context.catalog).length === 0,
    repairable: ({ context, event }) =>
      event.type === "CHOOSE" &&
      smallestRepair({ ...context.design, [event.slot]: event.option }, context.catalog, [event.slot])?.design[
        event.slot
      ] === event.option,
    same: ({ context, event }) => event.type === "CHOOSE" && context.design[event.slot] === event.option,
  },
  actions: {
    choose: assign(({ context, event }) => {
      if (event.type !== "CHOOSE") return {};
      return commit(
        context,
        { ...context.design, [event.slot]: event.option },
        `${optionName(context.catalog, event.slot, event.option)} fitted.`,
      );
    }),
    propose: assign(({ context, event }) => {
      if (event.type !== "CHOOSE") return {};
      const wanted = { ...context.design, [event.slot]: event.option };
      const repair = smallestRepair(wanted, context.catalog, [event.slot])!;
      return {
        proposal: {
          slot: event.slot,
          option: event.option,
          design: repair.design,
          changes: repair.changes,
          reasons: check(wanted, context.catalog).map((p) => p.message),
        },
      };
    }),
    undo: assign(({ context }) => {
      const design = context.past.at(-1);
      if (!design) return {};
      return {
        design,
        past: context.past.slice(0, -1),
        future: [context.design, ...context.future],
        proposal: null,
        message: "Undone.",
      };
    }),
    redo: assign(({ context }) => {
      const [design, ...future] = context.future;
      if (!design) return {};
      return { design, past: [...context.past, context.design], future, proposal: null, message: "Redone." };
    }),
  },
}).createMachine({
  id: "studio",
  initial: "editing",
  context: ({ input }) => ({
    catalog: input.catalog,
    design: input.design ?? DEFAULT_DESIGN,
    past: [],
    future: [],
    other: null,
    saved: null,
    proposal: null,
    message: "",
  }),
  on: {
    LOAD: {
      target: ".editing",
      actions: assign(({ context, event }) => ({
        ...commit(context, event.design, event.message ?? ""),
        saved: event.saved ?? null,
      })),
    },
    SAVED: { actions: assign(({ event }) => ({ saved: event.saved, message: event.saved ? "Design saved." : "" })) },
    RESTORE: { actions: assign(({ event }) => ({ design: event.design, saved: event.saved ?? null })) },
    UNDO: { target: ".editing", actions: "undo" },
    REDO: { target: ".editing", actions: "redo" },
    KEEP: { actions: assign(({ context }) => ({ other: context.design, message: "Design kept for comparison." })) },
    DROP: { actions: assign({ other: null, message: "Comparison closed." }) },
    SWAP: {
      target: ".editing",
      guard: ({ context }) => context.other !== null,
      actions: assign(({ context }) => ({
        ...commit(context, context.other!, "Showing the other design."),
        other: context.design,
      })),
    },
    CHOOSE: [
      { guard: "same", target: ".editing", actions: assign({ proposal: null }) },
      { guard: "fits", target: ".editing", actions: "choose" },
      { guard: "repairable", target: ".confirming", actions: "propose" },
    ],
    ENGRAVE: {
      actions: assign(({ context, event }) => {
        const design = { ...context.design, engraving: event.text };
        // Typing is one step in the history, not one for every letter.
        const typing = context.past.at(-1) && { ...context.past.at(-1)!, engraving: "" };
        const same = typing && JSON.stringify(typing) === JSON.stringify({ ...design, engraving: "" });
        return same ? { design, future: [] } : { ...commit(context, design, ""), message: "" };
      }),
    },
  },
  states: {
    editing: {},
    confirming: {
      on: {
        ACCEPT: {
          target: "editing",
          actions: assign(({ context }) =>
            context.proposal
              ? commit(
                  context,
                  context.proposal.design,
                  `${optionName(context.catalog, context.proposal.slot, context.proposal.option)} fitted, with ${context.proposal.changes.length} other change${context.proposal.changes.length === 1 ? "" : "s"}.`,
                )
              : {},
          ),
        },
        CANCEL: { target: "editing", actions: assign({ proposal: null }) },
      },
    },
  },
});
