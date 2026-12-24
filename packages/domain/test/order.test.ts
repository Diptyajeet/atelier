import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  addWorkingDays,
  applyEvent,
  can,
  canCancel,
  laterPayment,
  nextStage,
  PRODUCTION,
  replay,
  ROLES,
  SLOTS,
  type Action,
  type OrderEvent,
  type OrderState,
  type PaymentStatus,
} from "../src/index.ts";

const stages = PRODUCTION.map((s) => s.id);
const event = fc.oneof(
  fc.constantFrom<OrderEvent>(
    { type: "placed" },
    { type: "expired" },
    { type: "paid", reference: "r" },
    { type: "paid-too-late", reference: "r" },
    { type: "payment-failed", reference: "r" },
    { type: "cancelled", reason: "x" },
    { type: "refunded", reference: "r", reason: "x" },
  ),
  fc.constantFrom<OrderState>(...stages, "shipped", "delivered").map((to): OrderEvent => ({ type: "advanced", to })),
);

describe("orders", () => {
  it("replays to the state it reached, whatever was tried", () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 40 }), (tried) => {
        let state = applyEvent(null, { type: "placed" })!;
        const history: OrderEvent[] = [{ type: "placed" }];
        for (const e of tried) {
          const next = applyEvent(state, e);
          if (next === null) continue;
          history.push(e);
          state = next;
        }
        expect(replay(history)).toBe(state);
      }),
    );
  });

  it("never skips a stage", () => {
    const line: OrderState[] = ["paid"];
    while (nextStage(line.at(-1)!)) line.push(nextStage(line.at(-1)!)!);
    expect(line).toEqual(["paid", ...stages, "shipped", "delivered"]);
    for (const from of line)
      for (const to of line) expect(applyEvent(from, { type: "advanced", to }) === to).toBe(to === nextStage(from));
  });

  it("rejects histories that cannot have happened", () => {
    expect(() => replay([])).toThrow();
    expect(() => replay([{ type: "placed" }, { type: "advanced", to: "parts" }])).toThrow(/not allowed/);
    expect(canCancel("testing")).toBe(true);
    expect(canCancel("shipped")).toBe(false);
  });

  it("finishes every part of the watch exactly once", () => {
    expect(PRODUCTION.flatMap((s) => [...s.done]).sort()).toEqual([...SLOTS].sort());
  });

  it("settles payment news independent of its order", () => {
    const news = fc.array(fc.constantFrom<PaymentStatus>("pending", "failed", "paid", "refunded"), { minLength: 1 });
    const pair = news.chain((l) => fc.tuple(fc.constant(l), fc.shuffledSubarray(l, { minLength: l.length })));
    const settle = (l: PaymentStatus[]) => l.reduce(laterPayment, "pending");
    fc.assert(
      fc.property(pair, ([list, mixed]) => {
        expect(settle([...mixed, ...list])).toBe(settle(list));
      }),
    );
  });

  it("skips weekends", () => {
    expect(addWorkingDays(new Date("2026-12-24T10:00:00Z"), 2).toISOString().slice(0, 10)).toBe("2026-12-28");
  });
});

describe("roles", () => {
  const allowed: Record<(typeof ROLES)[number], Action[]> = {
    customer: [],
    viewer: ["workshop.view"],
    maker: ["workshop.view", "order.advance", "stock.adjust"],
    manager: [
      "workshop.view",
      "order.advance",
      "stock.adjust",
      "customer.view",
      "order.cancel",
      "payment.refund",
      "catalog.edit",
      "coupon.edit",
      "audit.view",
    ],
    owner: Object.keys(ACTIONS) as Action[],
  };
  for (const role of ROLES)
    it(`${role} may do exactly what the table says`, () => {
      for (const action of Object.keys(ACTIONS) as Action[])
        expect([action, can(role, action)]).toEqual([action, allowed[role].includes(action)]);
    });
});
