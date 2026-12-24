import { Box3, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { activeOptions, DEFAULT_DESIGN, FIRST_CATALOG, isValid, SLOTS, type Design } from "@atelier/domain";
import { ASSEMBLY, offsetAt, STAGE_SPANS, type PartId } from "../src/assembly.ts";
import { anchors, dimensions } from "../src/dimensions.ts";
import { buildBack, buildBackCrystal } from "../src/parts/back.ts";
import { buildBezel, buildCase, buildCrown, buildCrystal, buildInnerRing } from "../src/parts/case.ts";
import { buildDial, buildHand, buildHandCap, buildMarkers, buildSecondHand } from "../src/parts/dial.ts";
import { buildBridges, buildMainPlate, buildWheels, MOVEMENT_RADIUS } from "../src/parts/movement.ts";
import { buildBracelet, buildBuckle, buildStrapHalf } from "../src/parts/strap.ts";

/** Radius and height ranges, which is all that matters for parts stacked on one axis. */
interface Extent {
  minR: number;
  maxR: number;
  minZ: number;
  maxZ: number;
  box: Box3;
}

function measure(...geometries: (BufferGeometry | null)[]): Extent {
  const e: Extent = { minR: Infinity, maxR: 0, minZ: Infinity, maxZ: -Infinity, box: new Box3() };
  for (const g of geometries) {
    if (!g) continue;
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i));
      e.minR = Math.min(e.minR, r);
      e.maxR = Math.max(e.maxR, r);
      e.minZ = Math.min(e.minZ, p.getZ(i));
      e.maxZ = Math.max(e.maxZ, p.getZ(i));
    }
    g.computeBoundingBox();
    e.box.union(g.boundingBox!);
    expect(p.array.every(Number.isFinite)).toBe(true);
  }
  return e;
}

const cache = new Map<string, Extent>();
const memo = (key: string, make: () => Extent) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key)!;
};

/** Only the choices that change shape are used in each key. */
function extents(design: Design): Record<Exclude<PartId, "crown" | "strap12" | "strap6" | "buckle">, Extent> {
  const d = dimensions(design.size);
  const s = design.size;
  const wheels = buildOnce();
  return {
    crystal: memo(`crystal ${s} ${design.crystal}`, () => measure(buildCrystal(d, design.crystal))),
    bezel: memo(`bezel ${s} ${design.bezel}`, () => measure(buildBezel(d, design.bezel, "duo"))),
    secondHand: memo(`second ${s}`, () => measure(buildSecondHand(d))),
    minuteHand: memo(`minute ${s} ${design.hands}`, () =>
      measure(buildHand(d, design.hands, "minute"), buildHandCap(d)),
    ),
    hourHand: memo(`hour ${s} ${design.hands}`, () => measure(buildHand(d, design.hands, "hour"))),
    ring: memo(`ring ${s}`, () => measure(buildInnerRing(d))),
    dial: memo(`dial ${s} ${design.markers}`, () => measure(buildDial(d), buildMarkers(d, design.markers))),
    plate: memo("plate", () => measure(buildMainPlate())),
    train: wheels.train,
    balance: wheels.balance,
    bridges: memo("bridges", () => measure(buildBridges())),
    case: memo(`case ${s}`, () => measure(buildCase(d, "duo"))),
    back: memo(`back ${s}`, () => measure(buildBack(d, "duo"), buildBackCrystal(d))),
  };
}

function buildOnce() {
  return {
    train: memo("train", () => {
      const w = buildWheels();
      return measure(w.barrel.brass, w.centre.brass, w.third.brass, w.fourth.brass, w.escape.steel, w.pallet.steel);
    }),
    balance: memo("balance", () => {
      const w = buildWheels();
      return measure(w.balance.brass, w.balance.steel);
    }),
  };
}

/** Every valid mix of the choices that change shape. */
function* shapes(): Generator<Design> {
  const vary = ["size", "bezel", "dialTexture", "markers", "hands", "crystal", "strap", "buckle"] as const;
  function* fill(i: number, design: Design): Generator<Design> {
    const slot = vary[i];
    if (!slot) {
      if (isValid(design, FIRST_CATALOG)) yield design;
      return;
    }
    for (const option of activeOptions(FIRST_CATALOG, slot)) yield* fill(i + 1, { ...design, [slot]: option.id });
  }
  yield* fill(0, { ...DEFAULT_DESIGN });
}

describe("every valid configuration", () => {
  const all = [...shapes()];

  it("covers every option of every slot that changes shape", () => {
    expect(all.length).toBeGreaterThan(1000);
    for (const slot of SLOTS.filter((s) => s !== "metal" && s !== "finish" && s !== "dialColour" && s !== "movement")) {
      expect(new Set(all.map((d) => d[slot])).size).toBe(activeOptions(FIRST_CATALOG, slot).length);
    }
  });

  it("fits together when closed", () => {
    for (const design of all) {
      const e = extents(design);
      const d = dimensions(design.size);
      const label = JSON.stringify(design);
      // The hands clear the markers, each other and the crystal.
      expect(e.hourHand.minZ, label).toBeGreaterThan(e.dial.maxZ);
      const minuteBlade = memo(`blade ${design.size} ${design.hands}`, () =>
        measure(buildHand(d, design.hands, "minute")),
      );
      expect(minuteBlade.minZ, label).toBeGreaterThanOrEqual(e.hourHand.maxZ);
      // The underside of the crystal is at its seat; hands stay below it.
      expect(e.minuteHand.maxZ, label).toBeLessThan(anchors(d).crystalSeat[2]);
      expect(e.minuteHand.maxR, label).toBeLessThan(d.opening);
      // The crystal drops into the bezel, and the bezel sits inside the case edge.
      expect(e.crystal.maxR, label).toBeLessThan(e.bezel.minR);
      expect(e.bezel.maxR, label).toBeLessThan(d.caseRadius);
      expect(e.dial.maxR, label).toBeLessThanOrEqual(d.dialRadius + 1e-6);
      // The movement fits the case bore with the dial above and the back below.
      expect(MOVEMENT_RADIUS * d.scale, label).toBeLessThan(d.caseRadius - 2.6);
      expect(e.bridges.minZ, label).toBeGreaterThan(d.caseBottom);
      expect(e.plate.maxZ, label).toBeLessThan(-0.4);
    }
  });

  it("opens without any part passing through the next", () => {
    const order = ASSEMBLY.filter((s) => s.direction[0] === 0 && s.direction[1] === 0);
    for (const design of all) {
      const e = extents(design);
      const at = (step: (typeof order)[number], open: number) => {
        const z = offsetAt(step, open)[2];
        const x = e[step.part as keyof typeof e];
        return [x.minZ + z, x.maxZ + z] as const;
      };
      // Fully open, each layer is clear of the one below it.
      for (let i = 0; i < order.length - 1; i++) {
        const upper = at(order[i]!, 1);
        const lower = at(order[i + 1]!, 1);
        // Bridges rest inside the case ring, which has a hole wide enough for them.
        if (order[i]!.part === "bridges") continue;
        expect(upper[0], `${order[i]!.part} over ${order[i + 1]!.part} ${JSON.stringify(design)}`).toBeGreaterThan(
          lower[1],
        );
      }
    }
    // On the way, order along the axis never changes.
    for (let open = 0; open <= 1.0001; open += 0.01) {
      for (let i = 0; i < order.length - 1; i++) {
        expect(offsetAt(order[i]!, open)[2]).toBeGreaterThanOrEqual(offsetAt(order[i + 1]!, open)[2] - 1e-9);
      }
    }
  });
});

describe("straps", () => {
  for (const size of ["38", "41"]) {
    for (const kind of ["leather", "canvas", "links"] as const) {
      it(`${kind} fits between the lugs of the ${size} mm case and meets the buckle`, () => {
        const d = dimensions(size);
        for (const side of [1, -1] as const) {
          const e =
            kind === "links" ? measure(buildBracelet(d, side, "duo")) : measure(buildStrapHalf(d, side, kind).body);
          expect(Math.max(e.box.max.x, -e.box.min.x)).toBeLessThan(d.strapWidth / 2 + 0.01);
        }
        const buckle = measure(buildBuckle(d, kind === "links" ? "folding" : "pin", "duo"));
        const strap = measure(kind === "links" ? buildBracelet(d, 1, "duo") : buildStrapHalf(d, 1, kind).body);
        expect(buckle.box.intersectsBox(strap.box)).toBe(true);
      });
    }
  }
  it("seats the crown against the case", () => {
    for (const size of ["38", "41"]) {
      const d = dimensions(size);
      const crown = measure(buildCrown(d, "duo"));
      expect(crown.box.min.x).toBeLessThan(0);
      expect(crown.box.max.x).toBeGreaterThan(3);
    }
  });
});

describe("opening timeline", () => {
  it("is exactly closed at 0 and fully apart at 1", () => {
    for (const step of ASSEMBLY) {
      expect(offsetAt(step, 0).every((v) => Math.abs(v) < 1e-9)).toBe(true);
      const end = offsetAt(step, 1);
      step.direction.forEach((v, k) => expect(end[k]).toBeCloseTo(v * step.distance, 9));
    }
  });
  it("pauses after every stage", () => {
    for (const span of STAGE_SPANS) {
      expect(span.to - span.arrive).toBeGreaterThan(0.04);
      for (const step of ASSEMBLY.filter((s) => s.stage === span.stage)) {
        expect(offsetAt(step, span.arrive)).toEqual(offsetAt(step, span.to));
      }
    }
    expect(STAGE_SPANS.at(-1)!.to).toBeCloseTo(1, 9);
  });
});
