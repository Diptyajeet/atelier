import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  activeOptions,
  allocate,
  applyCoupon,
  DEFAULT_DESIGN,
  divideRounded,
  FIRST_CATALOG,
  formatPaise,
  percentOf,
  quote,
  rupees,
  SLOTS,
  STATES,
  totals,
  type Coupon,
  type DeliveryId,
  type Design,
} from "../src/index.ts";

describe("money", () => {
  it("rounds halves away from zero, once", () => {
    expect([divideRounded(5, 10), divideRounded(-5, 10), divideRounded(4, 10), divideRounded(15, 10)]).toEqual([
      1, -1, 0, 2,
    ]);
    expect(percentOf(rupees(100) + 1, 1800)).toBe(1800);
  });
  it("refuses decimals", () => {
    expect(() => percentOf(10.5, 100)).toThrow(RangeError);
    expect(() => formatPaise(0.1)).toThrow(RangeError);
  });
  it("splits an amount so the shares add up", () => {
    fc.assert(
      fc.property(
        fc.nat(1_000_000_000),
        fc.array(fc.nat(10_000), { minLength: 1, maxLength: 8 }),
        (amount, weights) => {
          const shares = allocate(amount, weights);
          expect(shares.reduce((a, b) => a + b, 0)).toBe(amount);
          expect(shares.every((s) => Number.isInteger(s) && s >= 0)).toBe(true);
        },
      ),
    );
  });
  it("formats in the Indian style", () => {
    expect(formatPaise(rupees(151_000)).replace(/\s/g, "")).toBe("₹1,51,000");
  });
});

describe("quote", () => {
  it("has a total equal to the sum of its lines, for any design", () => {
    const design = fc.record({
      ...Object.fromEntries(
        SLOTS.map((s) => [s, fc.constantFrom(...activeOptions(FIRST_CATALOG, s).map((o) => o.id))]),
      ),
      engraving: fc.constantFrom("", "A.K."),
    }) as unknown as fc.Arbitrary<Design>;
    fc.assert(
      fc.property(design, (d) => {
        const q = quote(d, FIRST_CATALOG);
        expect(q.total).toBe(q.lines.reduce((a, l) => a + l.amount, 0));
        expect(q.days).toBeGreaterThanOrEqual(FIRST_CATALOG.baseDays);
      }),
    );
  });
  it("adds a conditional price only when its rule applies", () => {
    const gold = quote({ ...DEFAULT_DESIGN, metal: "rose" }, FIRST_CATALOG);
    expect(gold.lines.some((l) => l.label === "Hand finishing on gold")).toBe(true);
    expect(quote(DEFAULT_DESIGN, FIRST_CATALOG).lines.some((l) => l.label === "Hand finishing on gold")).toBe(false);
  });
});

describe("tax", () => {
  it("keeps every part adding up to what is paid", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.nat(1000),
        fc.constantFrom(...Object.keys(STATES)),
        fc.constantFrom<DeliveryId>("standard", "express", "collect"),
        (goods, part, state, delivery) => {
          const discount = Math.floor((goods * part) / 1000);
          const t = totals({ goods, discount, delivery, state });
          expect(t.total).toBe(t.goods - t.discount + t.delivery);
          expect(t.taxable + t.tax.cgst + t.tax.sgst + t.tax.igst).toBe(t.total);
          expect(Math.abs(t.tax.cgst - t.tax.sgst)).toBeLessThanOrEqual(1);
          expect(t.tax.igst === 0 || t.tax.cgst === 0).toBe(true);
        },
      ),
    );
  });
  it("uses IGST between states and CGST with SGST inside Karnataka", () => {
    const goods = rupees(118_000);
    expect(totals({ goods, discount: 0, delivery: "standard", state: "MH" }).tax).toEqual({
      cgst: 0,
      sgst: 0,
      igst: rupees(18_000),
    });
    expect(totals({ goods, discount: 0, delivery: "standard", state: "KA" }).tax).toEqual({
      cgst: rupees(9_000),
      sgst: rupees(9_000),
      igst: 0,
    });
  });
});

describe("coupons", () => {
  const coupon: Coupon = {
    code: "BENCH10",
    kind: "percent",
    value: 1000,
    minimum: rupees(1000),
    cap: rupees(500),
    startsAt: "2026-01-01",
    endsAt: "2027-01-01",
    maxUses: 2,
    uses: 0,
    active: true,
  };
  const now = new Date("2026-06-01");
  it("applies a percentage up to its cap", () => {
    expect(applyCoupon(coupon, rupees(2000), now)).toEqual({ ok: true, discount: rupees(200) });
    expect(applyCoupon(coupon, rupees(90_000), now)).toEqual({ ok: true, discount: rupees(500) });
  });
  it("explains every refusal", () => {
    const reasons = [
      applyCoupon(null, 1, now),
      applyCoupon({ ...coupon, uses: 2 }, rupees(2000), now),
      applyCoupon(coupon, rupees(10), now),
      applyCoupon(coupon, rupees(2000), new Date("2028-01-01")),
      applyCoupon(coupon, rupees(2000), new Date("2020-01-01")),
    ];
    expect(new Set(reasons.map((r) => (r.ok ? "" : r.reason))).size).toBe(5);
  });
  it("never discounts more than the goods cost", () => {
    expect(applyCoupon({ ...coupon, kind: "amount", value: rupees(9999), cap: null }, rupees(1000), now)).toEqual({
      ok: true,
      discount: rupees(1000),
    });
  });
});
