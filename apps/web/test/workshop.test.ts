import { createRouterClient } from "@orpc/server";
import { randomUUID } from "node:crypto";
import { ACTIONS, can, DEFAULT_DESIGN, FIRST_CATALOG, quote, ROLES, type Action, type Role } from "@atelier/domain";
import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nobody, type Actor } from "../src/server/actor.ts";
import { router } from "../src/server/api/router.ts";
import { currentCatalog } from "../src/server/catalog.ts";
import { t, type Db } from "../src/server/db/index.ts";
import { getDesign, revive, saveDesign } from "../src/server/designs.ts";
import { hearNews } from "../src/server/orders/news.ts";
import { placeInput, placeOrder, startPayment } from "../src/server/orders/place.ts";
import { readAudit } from "../src/server/workshop/audit.ts";
import { board, orderDetail, orderList } from "../src/server/workshop/board.ts";
import { readCatalogue } from "../src/server/workshop/catalogue.ts";
import { coupons } from "../src/server/workshop/coupons.ts";
import { dashboard } from "../src/server/workshop/dashboard.ts";
import { setRole, staff } from "../src/server/workshop/people.ts";
import { stockList } from "../src/server/workshop/stock.ts";
import { guest, person, testDb } from "./helpers.ts";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await testDb());
  // These tests buy more watches than the sample stock holds.
  await db.update(t.stockItem).set({ onHand: 1000 });
}, 60_000);
afterAll(async () => close());

const client = (actor: Actor) =>
  createRouterClient(router, { context: { db, actor, headers: new Headers(), keepGuest: () => actor } });
const code = (work: Promise<unknown>) =>
  work.then(
    () => "ok",
    (e: { code: string }) => e.code,
  );
const lastLog = async () => (await db.select().from(t.auditLog).orderBy(desc(t.auditLog.id)).limit(1))[0];

/** Drafts are shared by the whole workshop, so each attempt starts without one. */
async function noDraft() {
  await db.delete(t.catalogVersion).where(eq(t.catalogVersion.status, "draft"));
}

async function paidOrder() {
  const me = guest();
  const { slug } = await placeOrder(
    db,
    me,
    placeInput.parse({
      key: randomUUID(),
      selection: DEFAULT_DESIGN,
      delivery: "collect",
      address: { name: "Asha", phone: "9876543210" },
      email: "a@example.test",
      expectedTotal: quote(DEFAULT_DESIGN, FIRST_CATALOG).total,
    }),
  );
  const action = await startPayment(db, me, { slug, provider: "simulator" });
  const reference = action.kind === "redirect" ? action.url.slice(5) : "";
  const [o] = await db.select().from(t.order).where(eq(t.order.slug, slug));
  await hearNews(db, "simulator", { event: slug, type: "t", reference, status: "paid", amount: o!.total });
  return slug;
}

/** One real attempt at everything the workshop can do, with the action it needs. */
const ATTEMPTS: [name: string, needs: Action, run: (actor: Actor) => Promise<unknown>][] = [
  ["dashboard", "workshop.view", (a) => dashboard(db, a)],
  ["board", "workshop.view", (a) => board(db, a)],
  ["order list", "workshop.view", (a) => orderList(db, a, {})],
  ["order", "workshop.view", (a) => orderDetail(db, a, "sample-001")],
  ["stock", "workshop.view", (a) => stockList(db, a)],
  ["catalogue", "workshop.view", (a) => readCatalogue(db, a)],
  ["coupons", "workshop.view", (a) => coupons(db, a)],
  ["audit log", "audit.view", (a) => readAudit(db, a)],
  ["check", "audit.view", (a) => client(a).workshop.check()],
  ["staff", "role.assign", (a) => staff(db, a)],
  ["move", "order.advance", async (a) => client(a).workshop.move({ slug: await paidOrder(), to: "parts" })],
  ["cancel", "order.cancel", async (a) => client(a).workshop.cancel({ slug: await paidOrder(), reason: "test" })],
  ["refund", "payment.refund", async (a) => client(a).workshop.refund({ slug: await paidOrder(), reason: "test" })],
  [
    "adjust stock",
    "stock.adjust",
    (a) => client(a).workshop.adjustStock({ slot: "strap", option: "navy", change: 1, reason: "count" }),
  ],
  [
    "drafts",
    "catalog.edit",
    async (a) => {
      await noDraft();
      await client(a).workshop.startDraft();
      await client(a).workshop.dropDraft();
    },
  ],
  [
    "publish",
    "catalog.publish",
    async (a) => {
      const boss = await person(db, "owner", true);
      await noDraft();
      await client(boss).workshop.startDraft();
      await client(a).workshop.publishDraft({ stamp: (await readCatalogue(db, boss)).stamp!, note: "same again" });
    },
  ],
  [
    "coupon",
    "coupon.edit",
    async (a) => {
      const name = `T${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
      await client(a).workshop.addCoupon({
        code: name,
        kind: "amount",
        value: 100,
        endsAt: new Date(Date.now() + 1e8),
      });
      await client(a).workshop.stopCoupon({ code: name });
    },
  ],
  [
    "roles",
    "role.assign",
    async (a) => client(a).workshop.setRole({ email: (await person(db)).email, role: "viewer" }),
  ],
];

describe("every role and every action", () => {
  for (const role of ROLES)
    it(
      role,
      async () => {
        const actor = await person(db, role, true);
        for (const [name, needs, run] of ATTEMPTS) {
          const expected = can(role, needs) ? "ok" : role === "customer" ? /not_found/i : /forbidden/i;
          expect(await code(run(actor)), `${role} ${name}`).toEqual(
            typeof expected === "string" ? expected : expect.stringMatching(expected),
          );
        }
      },
      40_000,
    );

  it("covers every action there is", () => {
    // "customer.view" changes what is shown, and has its own test below.
    const tried = new Set<Action>([...ATTEMPTS.map((a) => a[1]), "customer.view"]);
    expect([...tried].sort()).toEqual(Object.keys(ACTIONS).sort());
  });

  it("asks everyone for the second step, and strangers learn nothing", async () => {
    for (const role of ["viewer", "maker", "manager", "owner"] satisfies Role[]) {
      const weak = await person(db, role, false);
      for (const [name, , run] of ATTEMPTS.filter((a) => a[0] !== "publish"))
        expect(await code(run(weak)), `${role} ${name}`).toMatch(/unauthorized/i);
    }
    for (const [name, , run] of ATTEMPTS) expect(await code(run(nobody)), name).toMatch(/not_found/i);
  });

  it("does not send customer details to roles that may not see them", async () => {
    const maker = await person(db, "maker", true);
    const slug = await paidOrder();
    expect(
      JSON.stringify([await orderDetail(db, maker, slug), await board(db, maker), await orderList(db, maker, {})]),
    ).not.toMatch(/Asha|a@example/);
    expect((await orderDetail(db, await person(db, "manager", true), slug)).contact?.address.name).toBe("Asha");
  });
});

describe("changes", () => {
  it("moves one stage at a time and writes it down", async () => {
    const maker = await person(db, "maker", true);
    const slug = await paidOrder();
    expect(await code(client(maker).workshop.move({ slug, to: "testing" }))).toBe("CONFLICT");
    const results = await Promise.all([1, 2].map(() => code(client(maker).workshop.move({ slug, to: "parts" }))));
    expect(results.sort()).toEqual(["CONFLICT", "ok"]);
    expect(await lastLog()).toMatchObject({
      actorId: maker.userId,
      action: "order.advance",
      detail: { to: "Parts gathered" },
    });
  });

  it("never counts below what is promised", async () => {
    const maker = await person(db, "maker", true);
    const at = and(eq(t.stockItem.slot, "hands"), eq(t.stockItem.option, "leaf"));
    await db.update(t.stockItem).set({ onHand: 5, reserved: 3 }).where(at);
    const change = (n: number) =>
      code(client(maker).workshop.adjustStock({ slot: "hands", option: "leaf", change: n, reason: "count" }));
    expect(await change(-3)).toBe("CONFLICT");
    expect(await change(-2)).toBe("ok");
    expect((await Promise.all([change(4), change(5)])).join()).toBe("ok,ok");
    expect((await db.select().from(t.stockItem).where(at))[0]!.onHand).toBe(12);
  });

  it("keeps the last owner", async () => {
    const boss = await person(db, "owner", true);
    await db.update(t.user).set({ role: "customer" }).where(eq(t.user.role, "owner"));
    await db.update(t.user).set({ role: "owner" }).where(eq(t.user.id, boss.userId));
    expect(await code(setRole(db, boss, { email: boss.email, role: "viewer" }))).toBe("conflict");
    const second = await person(db, "owner", true);
    // Two owners removing each other at once: one stays.
    const both = await Promise.all(
      [
        setRole(db, boss, { email: second.email, role: "viewer" }),
        setRole(db, second, { email: boss.email, role: "viewer" }),
      ].map(code),
    );
    expect(both.sort()).toEqual(["conflict", "ok"]);
  });
});

describe("publishing a catalogue", () => {
  it("checks, publishes, and leaves saved designs explained", async () => {
    const boss = await person(db, "owner", true);
    const mine = await person(db);
    const { slug } = await saveDesign(db, mine, { name: "Old", selection: DEFAULT_DESIGN });
    const act = client(boss).workshop;
    await noDraft();
    await act.startDraft();
    expect(await code(act.startDraft())).toBe("CONFLICT");
    const first = await readCatalogue(db, boss);
    const { version: _, ...catalog } = structuredClone(first.draft!);
    const tan = catalog.options.find((o) => o.slot === "strap" && o.id === "tan")!;
    Object.assign(tan, { status: "discontinued", nearest: "black" });

    // A rule that makes a part impossible cannot go out.
    const bad = {
      ...catalog,
      rules: [
        ...catalog.rules,
        {
          id: "bad",
          kind: "excludes" as const,
          when: [{ slot: "strap" as const, in: ["navy"] }],
          slot: "buckle" as const,
          blocked: ["pin", "folding"],
          reason: "x",
        },
      ],
    };
    const saved = await act.saveDraft({ stamp: first.stamp!, catalog: bad });
    expect(saved.problems.join()).toMatch(/can never be chosen/);
    expect(await code(act.publishDraft({ stamp: saved.stamp, note: "bad" }))).toBe("BAD_REQUEST");
    expect(await code(act.saveDraft({ stamp: first.stamp!, catalog }))).toBe("CONFLICT");
    expect(
      await code(act.saveDraft({ stamp: saved.stamp, catalog: { ...catalog, options: catalog.options.slice(1) } })),
    ).toBe("BAD_REQUEST");

    const good = await act.saveDraft({ stamp: saved.stamp, catalog });
    expect(good.problems).toEqual([]);
    const before = await currentCatalog(db);
    await act.publishDraft({ stamp: good.stamp, note: "Tan leather is gone" });
    const now = await currentCatalog(db);
    expect(now.version).toBeGreaterThan(before.version);
    expect((await lastLog())!.detail.changes).toEqual([
      "strap/tan status: active → discontinued",
      "strap/tan nearest: none → black",
    ]);

    const old = await getDesign(db, mine, slug, "");
    expect(old.selection.strap).toBe("tan");
    expect(revive(old.selection, now)).toMatchObject({ selection: { strap: "black" }, changes: [{ slot: "strap" }] });
  });
});

it("shows a dashboard that adds up", async () => {
  const data = await dashboard(db, await person(db, "viewer", true));
  expect(data.weeks).toHaveLength(12);
  expect(data.weeks.reduce((n, w) => n + w.orders, 0)).toBeGreaterThan(50);
  expect(data.stages.every((s) => s.days > 0.5 && s.days < 12)).toBe(true);
  expect(data.counts.sample).toBeGreaterThan(60);
});
