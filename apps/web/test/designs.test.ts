import { DEFAULT_DESIGN, FIRST_CATALOG } from "@atelier/domain";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addAddress, addressInput, deleteAccount, exportData } from "../src/server/account.ts";
import { nobody } from "../src/server/actor.ts";
import { getAuth, actorFor } from "../src/server/auth.ts";
import { t, type Db } from "../src/server/db/index.ts";
import {
  changeDesign,
  claimGuest,
  collection,
  collectionInput,
  getDesign,
  myDesigns,
  removeDesign,
  revive,
  saveDesign,
  selectionInput,
} from "../src/server/designs.ts";
import { replaceMailer, type Mail } from "../src/server/mail.ts";
import { finishUpload, sniff, startUpload } from "../src/server/previews.ts";
import { guest, memoryStore, person, testDb } from "./helpers.ts";

let db: Db;
let close: () => Promise<void>;
const sent: Mail[] = [];
beforeAll(async () => {
  ({ db, close } = await testDb());
  replaceMailer({ send: async (mail) => void sent.push(mail) });
}, 40_000);
afterAll(async () => close());
const selection = DEFAULT_DESIGN;
const missing = expect.objectContaining({ code: "not_found" });

describe("saving", () => {
  it("adds a revision only when something changed", async () => {
    const me = guest();
    const first = await saveDesign(db, me, { name: "One", selection });
    expect(first).toMatchObject({ revision: 1, created: true });
    expect(await saveDesign(db, me, { slug: first.slug, name: "Renamed", selection })).toMatchObject({ revision: 1 });
    const second = await saveDesign(db, me, {
      slug: first.slug,
      name: "One",
      selection: { ...selection, strap: "navy" },
    });
    expect(second.revision).toBe(2);
    expect((await getDesign(db, me, first.slug, "")).selection.strap).toBe("navy");
  });

  it("refuses invalid combinations and unknown fields", async () => {
    await expect(
      saveDesign(db, guest(), { name: "Bad", selection: { ...selection, strap: "links" } }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(selectionInput.safeParse({ ...selection, price: 1 }).success).toBe(false);
  });

  it("needs a guest cookie or an account", async () => {
    await expect(saveDesign(db, nobody, { name: "x", selection })).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("privacy", () => {
  it("answers the same for private and missing designs", async () => {
    const me = await person(db);
    const { slug } = await saveDesign(db, me, { name: "Secret", selection });
    const other = await person(db);
    const errors = [];
    for (const [actor, s] of [
      [other, slug],
      [guest(), slug],
      [nobody, slug],
      [other, "does-not-exist"],
    ] as const)
      errors.push(await getDesign(db, actor, s, "").catch((e: Error) => ({ ...e, message: e.message })));
    expect(new Set(errors.map((e) => JSON.stringify(e))).size).toBe(1);
    expect(errors[0]).toEqual(missing);
    await expect(saveDesign(db, other, { slug, name: "Mine now", selection })).rejects.toEqual(missing);
    await expect(changeDesign(db, other, { slug, visibility: "public" })).rejects.toEqual(missing);
    await expect(removeDesign(db, other, slug)).rejects.toEqual(missing);
  });

  it("keeps link designs out of the collection, and engravings out of public ones", async () => {
    const me = await person(db);
    const { slug } = await saveDesign(db, me, { name: "For Mira", selection: { ...selection, engraving: "Mira" } });
    await changeDesign(db, me, { slug, visibility: "link" });
    expect((await getDesign(db, nobody, slug, "")).selection.engraving).toBe("Mira");
    const all = () => collection(db, nobody, collectionInput.parse({ limit: 48 }), "");
    expect((await all()).designs.map((d) => d.slug)).not.toContain(slug);
    await changeDesign(db, me, { slug, visibility: "public", byline: "D" });
    const shown = (await all()).designs.find((d) => d.slug === slug);
    expect(shown).toMatchObject({ byline: "D", selection: { engraving: "" }, mine: false });
    await changeDesign(db, me, { slug, visibility: "private" });
    await expect(getDesign(db, nobody, slug, "")).rejects.toEqual(missing);
  });

  it("needs an account to publish", async () => {
    const me = guest();
    const { slug } = await saveDesign(db, me, { name: "Guest", selection });
    await expect(changeDesign(db, me, { slug, visibility: "public" })).rejects.toMatchObject({ code: "unauthorized" });
  });
});

describe("collection", () => {
  it("filters, and pages without gaps or repeats", async () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await collection(db, nobody, collectionInput.parse({ limit: 5, cursor }), "");
      seen.push(...page.designs.map((d) => d.slug));
      cursor = page.next ?? undefined;
    } while (cursor);
    expect(seen.length).toBeGreaterThanOrEqual(12);
    expect(new Set(seen).size).toBe(seen.length);
    const bronze = await collection(db, nobody, collectionInput.parse({ metal: "bronze" }), "");
    expect(bronze.designs.every((d) => d.selection.metal === "bronze")).toBe(true);
    await expect(collection(db, nobody, collectionInput.parse({ cursor: "x" }), "")).rejects.toMatchObject({
      code: "invalid",
    });
  });
});

describe("signing in", () => {
  const cookies = (response: Response) =>
    response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

  it("moves guest designs into a new account through the email link", async () => {
    const secret = "A".repeat(32);
    const { guestHash } = await import("../src/server/actor.ts");
    const asGuest = { ...nobody, guest: guestHash(secret) };
    const { slug } = await saveDesign(db, asGuest, { name: "Before", selection });
    const auth = await getAuth(db);
    const base = "http://localhost:4310";
    const headers = { "content-type": "application/json", origin: base, cookie: `atelier_guest=${secret}` };
    const asked = await auth.handler(
      new Request(`${base}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers,
        body: JSON.stringify({ email: "New@Example.test", callbackURL: "/account" }),
      }),
    );
    expect(asked.status).toBe(200);
    const link = new URL(sent.at(-1)!.lines[1]!);
    const token = new URLSearchParams(link.hash.slice(1)).get("token")!;
    const use = () =>
      auth.handler(new Request(`${base}/api/auth/magic-link/verify?token=${token}&callbackURL=/account`, { headers }));
    const signedIn = await use();
    expect(signedIn.headers.getSetCookie().join()).toMatch(/HttpOnly/i);
    const actor = await actorFor(db, new Headers({ cookie: cookies(signedIn) }));
    expect(actor).toMatchObject({ email: "new@example.test", role: "customer", strong: false });
    expect((await myDesigns(db, actor, "")).map((d) => d.slug)).toEqual([slug]);
    expect(await myDesigns(db, asGuest, "")).toEqual([]);
    // A link works once.
    expect(cookies(await use())).not.toMatch(/session_token=\w/);
    await claimGuest(db, actor.userId!, asGuest.guest!);
    expect(await myDesigns(db, actor, "")).toHaveLength(1);
  });

  it("refuses requests from another site", async () => {
    const auth = await getAuth(db);
    const response = await auth.handler(
      new Request("http://localhost:4310/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://elsewhere.example",
          cookie: "atelier.session_token=x",
        },
        body: JSON.stringify({ email: "a@example.test" }),
      }),
    );
    expect(response.status).toBe(403);
  });

  it("does not let anyone choose a role", async () => {
    const auth = await getAuth(db);
    const me = await person(db);
    await auth.api.updateUser({ body: { role: "owner" } as never, headers: new Headers() }).catch(() => null);
    const [row] = await db.select().from(t.user).where(eq(t.user.id, me.userId));
    expect(row!.role).toBe("customer");
  });
});

describe("pictures", () => {
  const png = () =>
    sharp({ create: { width: 1300, height: 700, channels: 3, background: "#204a52" } })
      .withExif({ IFD0: { Copyright: "hidden text" } })
      .jpeg()
      .toBuffer();

  it("draws an upload again and removes what was hidden in it", async () => {
    const { store, incoming, files } = memoryStore();
    const me = await person(db);
    const { slug } = await saveDesign(db, me, { name: "Pictured", selection });
    const { id, url } = await startUpload(db, store, me, { slug, type: "image/jpeg", size: 5000 });
    incoming.set(url.slice(7), await png());
    const { file } = await finishUpload(db, store, me, id);
    const meta = await sharp(files.get(file)!).metadata();
    expect([meta.width, meta.height, meta.exif]).toEqual([1200, 630, undefined]);
    expect(incoming.size).toBe(0);
    expect((await getDesign(db, me, slug, "https://files.test")).picture).toBe(`https://files.test/${file}`);
    await expect(finishUpload(db, store, me, id)).rejects.toEqual(missing);
  });

  it("refuses files that only claim to be pictures", async () => {
    const { store, incoming } = memoryStore();
    const me = await person(db);
    const { slug } = await saveDesign(db, me, { name: "Fake", selection });
    for (const body of ["<svg xmlns='http://www.w3.org/2000/svg'/>", "\xff\xd8\xff not really", "GIF89a......"]) {
      const { id, url } = await startUpload(db, store, me, { slug, type: "image/jpeg", size: 500 });
      incoming.set(
        url.slice(7),
        Uint8Array.from(body, (c) => c.charCodeAt(0)),
      );
      await expect(finishUpload(db, store, me, id)).rejects.toMatchObject({ code: "invalid" });
    }
    expect(incoming.size).toBe(0);
    expect(sniff(new Uint8Array(3))).toBeNull();
  });

  it("only takes pictures from the owner", async () => {
    const { store } = memoryStore();
    const me = await person(db);
    const { slug } = await saveDesign(db, me, { name: "Shared", selection });
    await changeDesign(db, me, { slug, visibility: "link" });
    await expect(startUpload(db, store, guest(), { slug, type: "image/png", size: 500 })).rejects.toEqual(missing);
  });
});

describe("an older catalogue", () => {
  it("explains what is gone and offers the nearest", () => {
    const later = structuredClone(FIRST_CATALOG);
    const tan = later.options.find((o) => o.slot === "strap" && o.id === "tan")!;
    Object.assign(tan, { status: "discontinued", nearest: "black" });
    const result = revive(selection, later);
    expect(result.selection.strap).toBe("black");
    expect(result.changes).toEqual([{ slot: "strap", from: "tan", to: "black" }]);
    expect(result.reasons[0]).toMatch(/no longer made/);
    expect(revive(selection, FIRST_CATALOG).changes).toEqual([]);
  });
});

describe("leaving", () => {
  it("exports everything and then deletes it", async () => {
    const me = await person(db);
    const { slug } = await saveDesign(db, me, { name: "Last", selection });
    await addAddress(
      db,
      me,
      addressInput.parse({
        name: "A",
        phone: "+91 98765 43210",
        line1: "1 Road",
        city: "Pune",
        state: "MH",
        pin: "411001",
      }),
    );
    const data = await exportData(db, me);
    expect(data).toMatchObject({
      profile: { email: me.email },
      designs: [{ slug }],
      addresses: [{ phone: "9876543210" }],
    });
    expect(JSON.stringify(data)).not.toMatch(/token|secret|idempotency/i);
    await deleteAccount(db, me);
    expect(await db.select().from(t.design).where(eq(t.design.slug, slug))).toEqual([]);
    expect(await db.select().from(t.address).where(eq(t.address.userId, me.userId))).toEqual([]);
    expect(await db.select().from(t.user).where(eq(t.user.id, me.userId))).toEqual([]);
  });
});
