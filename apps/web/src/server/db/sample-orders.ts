import {
  addWorkingDays,
  completeDesign,
  FIRST_CATALOG,
  nextStage,
  quote,
  SLOTS,
  totals,
  type Design,
  type OrderEvent,
  type OrderState,
} from "@atelier/domain";
import type { Db } from "./index.ts";
import * as t from "./schema.ts";

/** Always the same numbers for the same seed. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const DAY = 86_400_000;
/** Usual working time of each stage in days. */
const TAKES: Record<string, number> = {
  parts: 1.5,
  casework: 6,
  dialwork: 5,
  movement: 7,
  assembly: 2.5,
  testing: 4,
  shipped: 1,
  delivered: 3,
};
const TASTE: Partial<Record<keyof Design, [string, number][]>> = {
  metal: [
    ["steel", 6],
    ["titanium", 3],
    ["bronze", 2],
    ["rose", 1],
  ],
  dialColour: [
    ["petrol", 5],
    ["ivory", 4],
    ["slate", 3],
    ["moss", 3],
    ["oxblood", 2],
    ["copper", 2],
  ],
  strap: [
    ["tan", 5],
    ["black", 4],
    ["navy", 3],
    ["olive", 2],
    ["links", 2],
  ],
};
const STATES = ["KA", "MH", "TN", "DL", "KL", "WB", "GJ"];

/** Invented orders for the dashboard and the board. They are marked, hold no stock, and send no mail. */
export async function seedOrders(tx: Db, version: number) {
  const roll = dice(38);
  const pick = <T>(list: [T, number][]): T => {
    let at = roll() * list.reduce((n, [, w]) => n + w, 0);
    return (list.find(([, w]) => (at -= w) < 0) ?? list[0]!)[0];
  };
  const now = Date.now();
  const orders: (typeof t.order.$inferInsert & { id: string })[] = [];
  const events: (typeof t.orderEvent.$inferInsert)[] = [];
  for (let i = 0; i < 74; i++) {
    const wish = Object.fromEntries(Object.entries(TASTE).map(([k, v]) => [k, pick(v)])) as Partial<Design>;
    for (const slot of SLOTS) {
      if (wish[slot]) continue;
      const all = FIRST_CATALOG.options.filter((o) => o.slot === slot);
      const tried = { ...wish, [slot]: all[Math.floor(roll() * all.length)]!.id };
      if (completeDesign(FIRST_CATALOG, tried)) wish[slot] = tried[slot]!;
    }
    const selection = completeDesign(FIRST_CATALOG, wish);
    if (!selection) continue;
    const price = quote(selection, FIRST_CATALOG);
    const state = STATES[Math.floor(roll() * STATES.length)]!;
    const { tax, ...sums } = totals({ goods: price.total, discount: 0, delivery: "standard", state });
    // A little busier in the recent weeks.
    let at = now - (1 - (i + 0.5) / 74) ** 1.5 * 82 * DAY - roll() * DAY;
    const createdAt = new Date(at);
    const id = crypto.randomUUID();
    const history: OrderEvent[] = [{ type: "placed" }, { type: "paid", reference: `sample-${i}` }];
    const times = [at, (at += 120_000)];
    let stage: OrderState = "paid";
    for (let to = nextStage(stage); to; to = nextStage(stage)) {
      at += TAKES[to]! * (0.7 + roll() * 0.7) * DAY;
      if (at > now) break;
      history.push({ type: "advanced", to });
      times.push(at);
      stage = to;
    }
    orders.push({
      id,
      slug: `sample-${String(i + 1).padStart(3, "0")}`,
      idempotencyKey: id,
      requestHash: "sample",
      email: "sample",
      state: stage,
      version: history.length,
      selection,
      catalogVersion: version,
      lines: price.lines.map(({ id: line, label, detail, amount }) => ({
        id: line,
        label,
        ...(detail ? { detail } : {}),
        amount,
      })),
      delivery: "standard",
      address: { name: `Sample customer ${i + 1}`, state },
      goods: sums.goods,
      discount: 0,
      deliveryPrice: 0,
      total: sums.total,
      taxable: sums.taxable,
      ...tax,
      days: price.days,
      dueOn: addWorkingDays(createdAt, price.days + 5)
        .toISOString()
        .slice(0, 10),
      demo: true,
      createdAt,
      updatedAt: new Date(times.at(-1)!),
    });
    events.push(
      ...history.map((body, n) => ({
        orderId: id,
        number: n + 1,
        type: body.type,
        body,
        actor: "sample",
        createdAt: new Date(times[n]!),
      })),
    );
  }
  await tx.insert(t.order).values(orders);
  await tx.insert(t.orderEvent).values(events);
}
