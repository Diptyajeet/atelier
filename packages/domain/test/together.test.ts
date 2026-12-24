import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  changedFields,
  DEFAULT_DESIGN,
  DESIGN_FIELDS,
  FIRST_CATALOG,
  isValid,
  rebase,
  settle,
  SLOTS,
  type Design,
} from "../src/index.ts";

/** Any choices at all, valid together or not. */
const anyDesign = fc.record({
  ...Object.fromEntries(
    SLOTS.map((slot) => [
      slot,
      fc.constantFrom(...FIRST_CATALOG.options.filter((o) => o.slot === slot).map((o) => o.id)),
    ]),
  ),
  engraving: fc.string({ maxLength: 40 }),
}) as unknown as fc.Arbitrary<Design>;

describe("a design shared by several people", () => {
  it("always settles on a watch that can be built, and the same one every time", () => {
    fc.assert(
      fc.property(anyDesign, (shared) => {
        const a = settle(shared, FIRST_CATALOG)!;
        const b = settle(Object.fromEntries(Object.entries(shared).reverse()), FIRST_CATALOG)!;
        expect(isValid(a.design, FIRST_CATALOG)).toBe(true);
        expect(b).toEqual(a);
        expect(a.changes.length === 0).toBe(isValid(shared, FIRST_CATALOG));
        expect(settle(a.design, FIRST_CATALOG)!.changes).toEqual([]);
      }),
    );
  });

  it("repairs what nobody could have sent through the studio", () => {
    const odd = settle({ ...DEFAULT_DESIGN, strap: "snakeskin", engraving: "<b>hi</b>" }, FIRST_CATALOG)!;
    expect(isValid(odd.design, FIRST_CATALOG)).toBe(true);
    expect(odd.reasons.length).toBeGreaterThan(0);
    expect(settle({ ...DEFAULT_DESIGN, strap: 3 }, FIRST_CATALOG)).toBeNull();
    expect(settle({}, FIRST_CATALOG)).toBeNull();
  });

  it("undo takes back my choice and keeps theirs", () => {
    const start = DEFAULT_DESIGN;
    const mine = { ...start, metal: "titanium" };
    const theirs = { ...mine, dialColour: "moss" };
    const [step] = rebase([start], mine, theirs);
    expect(step).toEqual({ ...start, dialColour: "moss" });
    // They changed the very part that my only step was about.
    const both = rebase([start, mine], mine, { ...mine, metal: "bronze" });
    expect(both).toHaveLength(1);
  });

  it("carries exactly their fields into every step", () => {
    fc.assert(
      fc.property(fc.array(anyDesign, { maxLength: 6 }), anyDesign, anyDesign, (steps, before, after) => {
        const theirs = changedFields(before, after);
        for (const step of rebase(steps, before, after)) {
          for (const f of theirs) expect(step[f]).toBe(after[f]);
          expect(steps.some((s) => DESIGN_FIELDS.every((f) => theirs.includes(f) || s[f] === step[f]))).toBe(true);
        }
      }),
    );
  });
});
