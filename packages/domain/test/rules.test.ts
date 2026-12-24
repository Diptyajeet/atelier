import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  activeOptions,
  availability,
  check,
  DEFAULT_DESIGN,
  findOption,
  FIRST_CATALOG,
  isValid,
  publishProblems,
  SLOTS,
  smallestRepair,
  type Catalog,
  type Design,
  type SlotId,
} from "../src/index.ts";

const catalog = FIRST_CATALOG;
const anyDesign: fc.Arbitrary<Design> = fc.record({
  ...(Object.fromEntries(
    SLOTS.map((slot) => [slot, fc.constantFrom(...activeOptions(catalog, slot).map((o) => o.id))]),
  ) as Record<SlotId, fc.Arbitrary<string>>),
  engraving: fc.string({ unit: fc.constantFrom(..."ABCdef 123.&"), maxLength: 34 }),
});

describe("catalogue", () => {
  it("can be published, with a valid default", () => {
    expect(publishProblems(catalog)).toEqual([]);
    expect(check(DEFAULT_DESIGN, catalog)).toEqual([]);
  });

  it("refuses rules that make an option impossible", () => {
    const broken: Catalog = {
      ...catalog,
      rules: [
        ...catalog.rules,
        {
          id: "no-pin-with-leather",
          kind: "excludes",
          when: [{ slot: "strap", in: ["tan", "black", "olive", "navy"] }],
          slot: "buckle",
          blocked: ["pin"],
          reason: "Test",
        },
      ],
    };
    expect(publishProblems(broken).join()).toContain("Pin buckle can never be chosen");
  });

  it("refuses unknown options, duplicates and decimal prices", () => {
    const [first] = catalog.options;
    const bad: Catalog = {
      ...catalog,
      options: [...catalog.options, { ...first!, price: 10.5 }],
      rules: [
        {
          id: "r",
          kind: "excludes",
          when: [{ slot: "size", in: ["99"] }],
          slot: "metal",
          blocked: ["steel"],
          reason: "",
        },
      ],
    };
    const text = publishProblems(bad).join("\n");
    expect(text).toContain("listed twice");
    expect(text).toContain("whole paise");
    expect(text).toContain("size/99");
  });
});

describe("check", () => {
  it("returns every problem, each with a reason", () => {
    const design: Design = {
      ...DEFAULT_DESIGN,
      metal: "bronze",
      strap: "links",
      dialTexture: "enamel",
      engraving: "x".repeat(30),
    };
    const ids = check(design, catalog).map((p) => p.ruleId);
    expect(ids).toEqual(
      expect.arrayContaining(["links-need-folding", "links-metals", "enamel-printed", "engraving-38"]),
    );
    expect(check(design, catalog).every((p) => p.message.length > 10)).toBe(true);
  });

  it("explains a discontinued option and offers the nearest one", () => {
    const later: Catalog = {
      ...catalog,
      version: 2,
      options: catalog.options.map((o) =>
        o.id === "tan" ? { ...o, status: "discontinued" as const, nearest: "black" } : o,
      ),
    };
    const [problem] = check(DEFAULT_DESIGN, later);
    expect(problem!.message).toBe("Tan leather is no longer made. The nearest option is Black leather.");
    expect(smallestRepair(DEFAULT_DESIGN, later)!.changes).toEqual([{ slot: "strap", from: "tan", to: "black" }]);
  });
});

describe("repair", () => {
  it("makes one change when one is enough, and keeps what was just chosen", () => {
    const design = { ...DEFAULT_DESIGN, strap: "links" };
    expect(smallestRepair(design, catalog, ["strap"])!.changes).toEqual([
      { slot: "buckle", from: "pin", to: "folding" },
    ]);
  });

  it("always ends in a valid design, and leaves valid designs alone", () => {
    fc.assert(
      fc.property(anyDesign, (design) => {
        const result = smallestRepair(design, catalog)!;
        expect(isValid(result.design, catalog)).toBe(true);
        if (isValid(design, catalog)) expect(result.changes).toEqual([]);
        // The same input gives the same answer on every client.
        expect(smallestRepair({ ...design }, catalog)).toEqual(result);
      }),
      { numRuns: 400 },
    );
  });

  it("never takes more changes than a brute force search over one change", () => {
    fc.assert(
      fc.property(anyDesign, (raw) => {
        const design = { ...raw, engraving: "" };
        if (isValid(design, catalog)) return;
        const single = SLOTS.some((slot) =>
          activeOptions(catalog, slot).some((o) => isValid({ ...design, [slot]: o.id }, catalog)),
        );
        if (single) expect(smallestRepair(design, catalog)!.changes).toHaveLength(1);
      }),
      { numRuns: 300 },
    );
  });

  it("keeps a valid design valid after any accepted change", () => {
    const steps = fc.array(fc.tuple(fc.constantFrom(...SLOTS), fc.nat(9)), { maxLength: 12 });
    fc.assert(
      fc.property(steps, (moves) => {
        let design = DEFAULT_DESIGN;
        for (const [slot, n] of moves) {
          const choices = availability(design, catalog, slot);
          const pick = choices[n % choices.length]!;
          if (pick.state === "impossible") continue;
          let next: Design = { ...design, [slot]: pick.option.id };
          if (pick.state === "needs-changes") for (const c of pick.changes) next = { ...next, [c.slot]: c.to };
          expect(isValid(next, catalog)).toBe(true);
          design = next;
        }
      }),
      { numRuns: 150 },
    );
  });
});

describe("names", () => {
  it("gives every option a name and a sentence for people who cannot see the watch", () => {
    for (const slot of SLOTS) {
      for (const o of activeOptions(catalog, slot)) {
        expect(findOption(catalog, slot, o.id)!.description).toMatch(/^[A-Z0-9].+\.$/);
      }
    }
  });
});
