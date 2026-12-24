import { createRouterClient } from "@orpc/server";
import { randomUUID } from "node:crypto";
import { DEFAULT_DESIGN } from "@atelier/domain";
import { readToken, ROOM_PURPOSE, SIGNATURE_HEADER, type Ticket } from "@atelier/shared";
import { desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "../src/server/actor.ts";
import { router } from "../src/server/api/router.ts";
import { t, type Db } from "../src/server/db/index.ts";
import { env } from "../src/server/env.ts";
import { changeRoom, readSession } from "../src/server/together.ts";
import { guest, person, testDb } from "./helpers.ts";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => void ({ db, close } = await testDb()), 60_000);
afterAll(async () => close());

const client = (actor: Actor) =>
  createRouterClient(router, { context: { db, actor, headers: new Headers(), keepGuest: () => actor } });
const code = (work: Promise<unknown>) =>
  work.then(
    () => "ok",
    (e: { code: string }) => e.code,
  );
const save = async (actor: Actor) =>
  (await client(actor).designs.save({ name: "Ours", selection: { ...DEFAULT_DESIGN, engraving: "A + B" } })).slug!;
const told = async (room: string) =>
  (await db.select().from(t.outbox).where(eq(t.outbox.topic, "room.change")).orderBy(desc(t.outbox.createdAt)))
    .map((row) => row.body as { room: string; action: string })
    .filter((body) => body.room === room)
    .map((body) => body.action);

describe("designing together", () => {
  it("opens one session for a design, however often it is started", async () => {
    const me = guest();
    const slug = await save(me);
    const made = await Promise.all([1, 2, 3].map(() => client(me).together.start({ slug, guests: "edit" })));
    expect(new Set(made.map((s) => s.id)).size).toBe(1);
  });

  it("gives each person a pass with their own rights, for this room only", async () => {
    const [owner, friend] = [guest(), guest()];
    const { id } = await client(owner).together.start({ slug: await save(owner), guests: "view" });
    const pass = async (actor: Actor, name = "") => {
      const { token } = await client(actor).together.ticket({ id, name });
      return readToken<Ticket>(env().EDGE_SECRET, ROOM_PURPOSE, token);
    };
    expect(await pass(owner)).toMatchObject({ room: id, role: "owner", start: { engraving: "A + B" } });
    expect(await pass(friend, "Ben")).toMatchObject({ room: id, role: "view", name: "Ben" });
    await client(owner).together.setGuests({ id, guests: "edit" });
    expect(await pass(friend)).toMatchObject({ role: "edit", name: "Guest" });
    expect(await told(id)).toEqual(["refresh"]);
  });

  it("does not tell guests how to reach the saved design", async () => {
    const owner = guest();
    const slug = await save(owner);
    const { id } = await client(owner).together.start({ slug, guests: "edit" });
    expect(JSON.stringify(await readSession(db, guest(), id))).not.toContain(slug);
    expect((await readSession(db, owner, id)).design?.slug).toBe(slug);
  });

  it("only lets the owner start, change or end it", async () => {
    const [owner, other] = [guest(), await person(db)];
    const slug = await save(owner);
    expect(await code(client(other).together.start({ slug, guests: "edit" }))).toBe("NOT_FOUND");
    const { id } = await client(owner).together.start({ slug, guests: "edit" });
    expect(await code(client(other).together.setGuests({ id, guests: "view" }))).toBe("NOT_FOUND");
    expect(await code(client(other).together.end({ id }))).toBe("NOT_FOUND");
    expect(await code(client(other).together.ticket({ id, name: "" }))).toBe("ok");
    await client(owner).together.end({ id });
    expect(await code(client(other).together.ticket({ id, name: "" }))).toBe("NOT_FOUND");
    expect(await code(client(other).together.ticket({ id: randomUUID(), name: "" }))).toBe("NOT_FOUND");
    expect(await told(id)).toEqual(["close"]);
  });

  it("closes the room when the design is deleted", async () => {
    const owner = guest();
    const slug = await save(owner);
    const { id } = await client(owner).together.start({ slug, guests: "edit" });
    await client(owner).designs.remove({ slug });
    expect(await told(id)).toEqual(["close"]);
    expect(await code(client(owner).together.ticket({ id, name: "" }))).toBe("NOT_FOUND");
  });

  it("signs what it tells the room, and tries again when the room does not answer", async () => {
    let seen: Request | undefined;
    const answer = (status: number) =>
      (async (url: URL, init: RequestInit) => {
        seen = new Request(url, init);
        return new Response(null, { status });
      }) as unknown as typeof fetch;
    await changeRoom({ room: "abc", action: "close" }, answer(200));
    expect(seen!.url).toMatch(/\/rooms\/abc$/);
    expect(seen!.headers.get(SIGNATURE_HEADER)).toBeTruthy();
    await expect(changeRoom({ room: "abc", action: "close" }, answer(503))).rejects.toThrow("503");
  });
});
