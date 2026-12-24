import { randomUUID } from "node:crypto";
import * as fc from "fast-check";
import { DEFAULT_DESIGN, DELIVERY, FIRST_CATALOG, quote, sum, type PaymentStatus } from "@atelier/domain";
import { signBody, SIGNATURE_HEADER } from "@atelier/shared";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/server/actor.ts";
import { t, type Db } from "../src/server/db/index.ts";
import { replaceMailer, type Mail } from "../src/server/mail.ts";
import { advance, cancel, cancelMine, expireOrder } from "../src/server/orders/change.ts";
import { runJob } from "../src/server/orders/jobs.ts";
import { hearNews } from "../src/server/orders/news.ts";
import { checkCoupon, couponInput, placeInput, placeOrder, startPayment } from "../src/server/orders/place.ts";
import { readOrder } from "../src/server/orders/read.ts";
import { historyAgrees, reconcile } from "../src/server/orders/reconcile.ts";
import { drain, enqueue, planWakes, type Job } from "../src/server/outbox.ts";
import { providerById } from "../src/server/payments/index.ts";
import { simulate } from "../src/server/payments/simulator.ts";
import { guest, person, testDb } from "./helpers.ts";

let db: Db;
let close: () => Promise<void>;
let real: boolean;
const sent: Mail[] = [];
beforeAll(async () => {
  ({ db, close, real } = await testDb());
  replaceMailer({ send: async (mail) => void sent.push(mail) });
}, 60_000);
afterAll(async () => close());

const goods = quote(DEFAULT_DESIGN, FIRST_CATALOG).total;
const address = { name: "Asha", phone: "9876543210", line1: "1 Road", city: "Pune", state: "MH", pin: "411001" };
const input = (change: object = {}) =>
  placeInput.parse({
    key: randomUUID(),
    selection: DEFAULT_DESIGN,
    delivery: "standard",
    address,
    email: "a@example.test",
    expectedTotal: goods,
    ...change,
  });
const order = async (slug: string) => (await db.select().from(t.order).where(eq(t.order.slug, slug)))[0]!;
const stock = async (slot = "strap", option = "tan") =>
  (
    await db
      .select()
      .from(t.stockItem)
      .where(and(eq(t.stockItem.slot, slot), eq(t.stockItem.option, option)))
  )[0]!;
const setStock = (onHand: number, slot = "strap", option = "tan") =>
  db
    .update(t.stockItem)
    .set({ onHand, reserved: 0 })
    .where(and(eq(t.stockItem.slot, slot), eq(t.stockItem.option, option)));

/** An order with an open payment. */
async function waiting(actor: Actor = guest(), change: object = {}) {
  const { slug } = await placeOrder(db, actor, input(change));
  const action = await startPayment(db, actor, { slug, provider: "simulator" });
  const reference = action.kind === "redirect" ? action.url.slice(5) : "";
  const row = await order(slug);
  const tell = (status: PaymentStatus, event: string = status, amount = row.total) =>
    hearNews(db, "simulator", { event: `${reference}:${event}`, type: "test", reference, status, amount });
  return { actor, slug, reference, id: row.id, tell };
}

beforeEach(async () => {
  await db.delete(t.outbox);
  await db.delete(t.order);
  await db.update(t.stockItem).set({ onHand: 500, reserved: 0 });
  sent.length = 0;
});

describe("placing an order", () => {
  it("works out money itself and adds up", async () => {
    const { slug } = await placeOrder(
      db,
      guest(),
      input({
        delivery: "express",
        coupon: "bench10",
        expectedTotal: goods - Math.min(goods / 10, 2_500_000) + DELIVERY.express.price,
      }),
    );
    const o = await order(slug);
    expect(sum(o.lines.map((l) => l.amount))).toBe(o.goods);
    expect(o.goods - o.discount + o.deliveryPrice).toBe(o.total);
    expect(o.taxable + o.cgst + o.sgst + o.igst).toBe(o.total);
    expect(o.igst).toBeGreaterThan(0);
    expect((await stock()).reserved).toBe(1);
  });

  it("never trusts the total of the browser", async () => {
    await expect(placeOrder(db, guest(), input({ expectedTotal: 100 }))).rejects.toMatchObject({
      code: "conflict",
      data: { reason: "price", total: goods },
    });
    expect(placeInput.safeParse({ ...input(), total: 1 }).data).not.toHaveProperty("total");
    expect((await stock()).reserved).toBe(0);
  });

  it("returns the same order for the same key, and refuses the key for anything else", async () => {
    const me = guest();
    const once = input();
    const all = await Promise.all([1, 2, 3, 4].map(() => placeOrder(db, me, once)));
    expect(new Set(all.map((o) => o.slug)).size).toBe(1);
    expect((await stock()).reserved).toBe(1);
    await expect(placeOrder(db, me, { ...once, email: "b@example.test" })).rejects.toMatchObject({ code: "conflict" });
    await expect(placeOrder(db, guest(), once)).rejects.toMatchObject({ code: "conflict" });
  });

  it("sells the last part once, whoever is faster", async () => {
    await setStock(1);
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => placeOrder(db, guest(), input())));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected") expect(r.reason).toMatchObject({ data: { reason: "stock", slot: "strap" } });
    expect(await stock()).toMatchObject({ onHand: 1, reserved: 1 });
    // The losers gave back every other part.
    expect((await stock("metal", DEFAULT_DESIGN.metal)).reserved).toBe(1);
  });

  it("does not use a coupon more often than allowed", async () => {
    const dates = { startsAt: new Date(0), endsAt: new Date(4e12) };
    await db
      .insert(t.coupon)
      .values({ code: "TWICE", kind: "amount", value: 1000, maxUses: 2, ...dates })
      .onConflictDoNothing();
    await db.update(t.coupon).set({ uses: 0 }).where(eq(t.coupon.code, "TWICE"));
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => placeOrder(db, guest(), input({ coupon: "TWICE", expectedTotal: goods - 1000 }))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect((await stock()).reserved).toBe(2);
  });

  it("explains coupons that cannot be used", async () => {
    await expect(
      checkCoupon(db, guest(), couponInput.parse({ coupon: "lastyear", selection: DEFAULT_DESIGN })),
    ).rejects.toThrow(/expired/);
    await expect(
      checkCoupon(db, guest(), couponInput.parse({ coupon: "nope", selection: DEFAULT_DESIGN })),
    ).rejects.toThrow(/not known/);
  });
});

describe("news about payments", () => {
  it("ends in the same state for any order and repetition", async () => {
    const news = fc.array(fc.constantFrom<PaymentStatus>("pending", "failed", "paid", "refunded"), {
      minLength: 1,
      maxLength: 7,
    });
    await fc.assert(
      fc.asyncProperty(news, async (list) => {
        const best = (["refunded", "paid", "failed", "pending"] as const).find((s) => list.includes(s))!;
        const o = await waiting();
        for (const [i, status] of list.entries()) await o.tell(status, i % 2 ? status : `${status}-${i}`);
        const expected = { refunded: "refunded", paid: "paid", failed: "pending", pending: "pending" }[best];
        expect((await order(o.slug)).state).toBe(expected);
        expect(await historyAgrees(db, o.id)).toBe(true);
        const s = await stock();
        expect(s.reserved).toBeLessThanOrEqual(s.onHand);
      }),
      { numRuns: real ? 40 : 20 },
    );
    // Many orders, one after the other. A test that runs out of time goes on in the background and disturbs the next.
  }, 60_000);

  it("applies one of many copies that arrive together", async () => {
    const o = await waiting();
    const results = await Promise.all(Array.from({ length: 8 }, () => o.tell("paid")));
    expect(results.sort()).toEqual(["applied", ...Array<string>(7).fill("duplicate")]);
    const jobs = await db.select().from(t.outbox).where(eq(t.outbox.topic, "production.start"));
    expect(jobs).toHaveLength(1);
  });

  it("does not accept another amount or an unknown payment", async () => {
    const o = await waiting();
    expect(await o.tell("paid", "cheap", 1)).toBe("wrong-amount");
    expect((await order(o.slug)).state).toBe("pending");
    expect(
      await hearNews(db, "simulator", { event: "x", type: "t", reference: "sim_unknown", status: "paid", amount: 1 }),
    ).toBe("unknown");
  });

  it("checks signatures on the raw body", async () => {
    const provider = providerById(db, "simulator")!;
    const body = JSON.stringify({ event: "e", type: "t", reference: "r", status: "paid", amount: 5 });
    const secret = "local-only-simulator-do-not-use-on-a-server";
    const read = (raw: string, signature: string) => provider.read(raw, new Headers({ [SIGNATURE_HEADER]: signature }));
    expect(await read(body, await signBody(secret, body))).toMatchObject({ status: "paid" });
    expect(await read(body.replace("5", "6"), await signBody(secret, body))).toBeNull();
    expect(await read(body, await signBody("another secret", body))).toBeNull();
    expect(await read(body, await signBody(secret, body, Date.now() - 3600_000))).toBeNull();
    expect(await read(body, "")).toBeNull();
  });
});

describe("time running out", () => {
  const later = () => new Date(Date.now() + 3600_000);

  it("gives parts back once, and only for unpaid orders", async () => {
    const o = await waiting();
    expect(await expireOrder(db, o.id)).toBe(false);
    const all = await Promise.all([expireOrder(db, o.id, later()), expireOrder(db, o.id, later())]);
    expect(all.filter(Boolean)).toHaveLength(1);
    expect((await stock()).reserved).toBe(0);
    const paid = await waiting();
    await paid.tell("paid");
    expect(await expireOrder(db, paid.id, later())).toBe(false);
    expect((await stock()).reserved).toBe(1);
  });

  it("goes on when late money finds the parts still there", async () => {
    const o = await waiting();
    await expireOrder(db, o.id, later());
    await o.tell("paid");
    expect((await order(o.slug)).state).toBe("paid");
    expect((await stock()).reserved).toBe(1);
  });

  it("sends late money back when the parts are gone", async () => {
    await setStock(1);
    const o = await waiting();
    await expireOrder(db, o.id, later());
    await placeOrder(db, guest(), input());
    await o.tell("paid");
    expect((await order(o.slug)).state).toBe("expired");
    expect((await stock("metal", DEFAULT_DESIGN.metal)).reserved).toBe(1);
    expect(await db.select().from(t.outbox).where(eq(t.outbox.topic, "payment.refund"))).toHaveLength(1);
    expect(await historyAgrees(db, o.id)).toBe(true);
  });

  it("settles a payment and the end of the time in the same moment", async () => {
    for (let i = 0; i < 5; i++) {
      const o = await waiting();
      await Promise.all([expireOrder(db, o.id, later()), o.tell("paid")]);
      expect((await order(o.slug)).state).toBe("paid");
      expect(await historyAgrees(db, o.id)).toBe(true);
    }
    expect((await stock()).reserved).toBe(5);
  });
});

describe("the whole way", () => {
  /** Does all follow-up work as if every wait were over. */
  async function finish() {
    const post = (async (_: URL, init: RequestInit) => {
      const news = await providerById(db, "simulator")!.read(init.body as string, new Headers(init.headers));
      if (!news || news === "skip") return new Response(null, { status: 401 });
      await hearNews(db, "simulator", news);
      return new Response();
    }) as unknown as typeof fetch;
    for (let i = 0; i < 30; i++) {
      // Everything but the end of the reservation, which really should wait.
      const now = await db
        .update(t.outbox)
        .set({ availableAt: new Date(0) })
        .where(and(eq(t.outbox.attempts, 0)))
        .returning();
      await db.delete(t.outbox).where(eq(t.outbox.topic, "order.expire"));
      if (!now.length) return;
      // Each job arrives twice.
      await drain(db, async (job: Job) => {
        await runJob(db, job, post);
        if (job.topic !== "production.step" && job.topic !== "production.start") await runJob(db, job, post);
      });
    }
  }

  it("takes an order from payment to delivery", async () => {
    const o = await waiting();
    await simulate(db, o.reference, "duplicate");
    await finish();
    const view = await readOrder(db, o.actor, o.slug);
    expect(view.state).toBe("delivered");
    expect(view.events.map((e) => e.event.type)).toEqual(["placed", "paid", ...Array<string>(8).fill("advanced")]);
    expect(await stock()).toMatchObject({ onHand: 499, reserved: 0 });
    expect(new Set(sent.map((m) => m.key)).size).toBe(3);
    expect(sent[0]!.subject).toMatch(/is paid/);
    expect(await reconcile(db)).toEqual([]);
  });

  it("refunds a cancelled order", async () => {
    const o = await waiting();
    await simulate(db, o.reference, "success");
    await o.tell("paid", "paid");
    await db.delete(t.outbox);
    await cancelMine(db, o.actor, o.slug);
    await finish();
    expect((await order(o.slug)).state).toBe("refunded");
    expect(await stock()).toMatchObject({ onHand: 500, reserved: 0 });
  });

  it("refuses to cancel twice, or once the watch has left", async () => {
    const o = await waiting();
    await cancel(db, o.id, "x", "test");
    await expect(cancel(db, o.id, "x", "test")).rejects.toMatchObject({ code: "conflict" });
    await expect(advance(db, o.id, "parts", "test")).rejects.toMatchObject({ code: "conflict" });
  });

  it("finds a payment whose message got lost", async () => {
    const o = await waiting();
    await simulate(db, o.reference, "quiet");
    await finish();
    expect((await order(o.slug)).state).toBe("pending");
    const findings = await reconcile(db, new Date(Date.now() + 5 * 60_000));
    expect(findings).toEqual([expect.objectContaining({ repaired: true })]);
    expect((await order(o.slug)).state).toBe("paid");
  });

  it("reports stock that does not match", async () => {
    await db
      .update(t.stockItem)
      .set({ reserved: 3 })
      .where(and(eq(t.stockItem.slot, "strap"), eq(t.stockItem.option, "navy")));
    expect(await reconcile(db)).toEqual([expect.objectContaining({ order: "Stock", repaired: false })]);
  });
});

describe("whose order it is", () => {
  it("hides orders from everyone else, and opens them with the key from the mail", async () => {
    const o = await waiting();
    const missing = expect.objectContaining({ code: "not_found" });
    await expect(readOrder(db, guest(), o.slug)).rejects.toEqual(missing);
    await expect(startPayment(db, guest(), { slug: o.slug, provider: "simulator" })).rejects.toEqual(missing);
    await expect(cancelMine(db, await person(db), o.slug)).rejects.toEqual(missing);
    await runJob(db, { id: "1", topic: "mail", body: { order: o.id, kind: "confirmed" }, trace: null });
    const link = new URL(sent[0]!.lines.find((l) => l.startsWith("http"))!);
    const key = link.searchParams.get("key")!;
    expect(await readOrder(db, guest(), o.slug, key)).toMatchObject({ mine: false, state: "pending" });
    const other = await waiting();
    await expect(readOrder(db, guest(), other.slug, key)).rejects.toEqual(missing);
  });
});

describe("the outbox", () => {
  it("gives each job to one worker", async () => {
    await db.insert(t.outbox).values(Array.from({ length: 40 }, (_, i) => ({ topic: "mail", body: { i } })));
    const seen: string[] = [];
    const work = () => drain(db, async (job) => void seen.push(job.id), 15);
    await Promise.all([work(), work(), work(), work()]);
    await work();
    expect(seen).toHaveLength(40);
    expect(new Set(seen).size).toBe(40);
  });

  it("asks to be woken when planned work is due, once for each moment", async () => {
    await enqueue(db, "order.expire", { order: "a" }, 900);
    await enqueue(db, "order.expire", { order: "b" }, 20);
    await enqueue(db, "order.expire", { order: "c" });
    await db.insert(t.outbox).values([
      { topic: "mail", body: {}, availableAt: new Date(Date.now() + 60_000), doneAt: new Date() },
      {
        topic: "mail",
        body: {},
        availableAt: new Date(Date.now() + 60_000),
        createdAt: new Date(Date.now() - 300_000),
      },
    ]);
    const wakes: number[] = [];
    await planWakes(db, async (seconds) => void wakes.push(seconds));
    wakes.sort((a, b) => a - b);
    expect(wakes).toHaveLength(2);
    // Never before the work is due.
    expect(wakes[0]).toBeGreaterThanOrEqual(20);
    expect(wakes[0]).toBeLessThanOrEqual(22);
    expect(wakes[1]).toBeGreaterThanOrEqual(900 - 1);
    expect(wakes[1]).toBeLessThanOrEqual(902);
  });

  it("tries again later when a job fails", async () => {
    await db.insert(t.outbox).values({ topic: "mail", body: {} });
    await drain(db, async () => Promise.reject(new Error("no")));
    const [row] = await db.select().from(t.outbox);
    expect(row).toMatchObject({ attempts: 1, doneAt: null, lastError: "Error: no" });
    expect(row!.availableAt.getTime()).toBeGreaterThan(Date.now());
  });
});
