import { DEFAULT_DESIGN, FIRST_CATALOG, isValid, SLOTS } from "@atelier/domain";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createActor } from "xstate";
import { studioMachine, type StudioEvent } from "../src/studio/machine.ts";

const start = () => {
  const actor = createActor(studioMachine, { input: { catalog: FIRST_CATALOG } });
  actor.start();
  return actor;
};

describe("studio", () => {
  it("fits a compatible part at once", () => {
    const a = start();
    a.send({ type: "CHOOSE", slot: "hands", option: "leaf" });
    expect(a.getSnapshot().context.design.hands).toBe("leaf");
    expect(a.getSnapshot().value).toBe("editing");
  });

  it("asks before changing other parts, and explains why", () => {
    const a = start();
    a.send({ type: "CHOOSE", slot: "strap", option: "links" });
    const { context, value } = a.getSnapshot();
    expect(value).toBe("confirming");
    expect(context.design).toEqual(DEFAULT_DESIGN);
    expect(context.proposal?.changes).toContainEqual({ slot: "buckle", from: "pin", to: "folding" });
    expect(context.proposal?.reasons[0]).toMatch(/folding clasp/);
    a.send({ type: "ACCEPT" });
    expect(a.getSnapshot().context.design).toMatchObject({ strap: "links", buckle: "folding" });
    a.send({ type: "UNDO" });
    expect(a.getSnapshot().context.design).toEqual(DEFAULT_DESIGN);
  });

  it("treats typing as one step in the history", () => {
    const a = start();
    for (const text of ["M", "Mi", "Mir", "Mira"]) a.send({ type: "ENGRAVE", text });
    expect(a.getSnapshot().context.design.engraving).toBe("Mira");
    a.send({ type: "UNDO" });
    expect(a.getSnapshot().context.design.engraving).toBe("");
  });

  it("swaps two designs back and forth", () => {
    const a = start();
    a.send({ type: "KEEP" });
    a.send({ type: "CHOOSE", slot: "dialColour", option: "moss" });
    a.send({ type: "SWAP" });
    expect(a.getSnapshot().context.design.dialColour).toBe("petrol");
    expect(a.getSnapshot().context.other?.dialColour).toBe("moss");
  });

  it("stays valid through any order of events, and undo returns to the start", () => {
    const choices = FIRST_CATALOG.options.map((o): StudioEvent => ({ type: "CHOOSE", slot: o.slot, option: o.id }));
    const event = fc.oneof(
      { weight: 6, arbitrary: fc.constantFrom(...choices) },
      { weight: 3, arbitrary: fc.constant<StudioEvent>({ type: "ACCEPT" }) },
      fc.constantFrom<StudioEvent>(
        { type: "CANCEL" },
        { type: "UNDO" },
        { type: "REDO" },
        { type: "KEEP" },
        { type: "SWAP" },
      ),
    );
    fc.assert(
      fc.property(fc.array(event, { maxLength: 25 }), (events) => {
        const a = start();
        for (const e of events) {
          a.send(e);
          const { design } = a.getSnapshot().context;
          expect(isValid(design, FIRST_CATALOG)).toBe(true);
          expect(SLOTS.every((s) => design[s])).toBe(true);
        }
        for (let i = 0; i < 60; i++) a.send({ type: "UNDO" });
        expect(a.getSnapshot().context.design).toEqual(DEFAULT_DESIGN);
      }),
      { numRuns: 60 },
    );
  });
});
