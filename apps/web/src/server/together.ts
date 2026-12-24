import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Design } from "@atelier/domain";
import { makeToken, ROOM_PURPOSE, SIGNATURE_HEADER, signBody, type RoomRole, type Ticket } from "@atelier/shared";
import type { Actor } from "./actor.ts";
import { currentCatalog } from "./catalog.ts";
import type { Db } from "./db/index.ts";
import * as t from "./db/schema.ts";
import { isMine, mine, revive } from "./designs.ts";
import { env } from "./env.ts";
import { notFound } from "./errors.ts";
import { limit } from "./limit.ts";
import { enqueue } from "./outbox.ts";

export const guestsInput = z.enum(["edit", "view"]);
export type Guests = z.output<typeof guestsInput>;
/** What others see beside a pointer. */
export const personInput = z.string().trim().max(24).default("");

/** Opens a session for one of your designs, or returns the one that is already open. */
export async function startSession(db: Db, actor: Actor, input: { slug: string; guests: Guests }) {
  return db.transaction(async (tx) => {
    const [design] = await tx
      .select({ id: t.design.id })
      .from(t.design)
      .where(and(eq(t.design.slug, input.slug), mine(actor)))
      .for("update");
    if (!design) throw notFound("design");
    const [open] = await tx
      .select()
      .from(t.sharedSession)
      .where(and(eq(t.sharedSession.designId, design.id), isNull(t.sharedSession.closedAt)));
    if (open) return { id: open.id };
    const [made] = await tx
      .insert(t.sharedSession)
      .values({ designId: design.id, guests: input.guests })
      .returning({ id: t.sharedSession.id });
    return made!;
  });
}

export interface SessionView {
  id: string;
  name: string;
  role: RoomRole;
  guests: Guests;
  /** The newest saved version. An empty room starts from it. */
  start: Design;
  /** Only for the owner, so that saving goes on in the same design. */
  design: { slug: string; visibility: "private" | "link" | "public"; byline: string; selection: Design } | null;
}

/** Whoever has the link may come in, until the owner ends the session. */
export async function readSession(db: Db, actor: Actor, id: string): Promise<SessionView> {
  if (!z.uuid().safeParse(id).success) throw notFound("session");
  const [found] = await db
    .select({ session: t.sharedSession, design: t.design, selection: t.designRevision.selection })
    .from(t.sharedSession)
    .innerJoin(t.design, eq(t.design.id, t.sharedSession.designId))
    .innerJoin(
      t.designRevision,
      and(eq(t.designRevision.designId, t.design.id), eq(t.designRevision.number, t.design.revision)),
    )
    .where(and(eq(t.sharedSession.id, id), isNull(t.sharedSession.closedAt)))
    .orderBy(desc(t.sharedSession.createdAt));
  if (!found) throw notFound("session");
  const { session, design, selection } = found;
  const owner = isMine(actor, design);
  return {
    id,
    name: design.name,
    role: owner ? "owner" : session.guests,
    guests: session.guests,
    start: revive(selection, await currentCatalog(db)).selection,
    design: owner ? { slug: design.slug, visibility: design.visibility, byline: design.byline, selection } : null,
  };
}

/** A pass for one connection. The browser asks for a new one each time it connects, so changed rights count at once. */
export async function ticketFor(db: Db, actor: Actor, input: { id: string; name: string }) {
  await limit(db, `ticket:${input.id}`, 300, 60);
  const session = await readSession(db, actor, input.id);
  const name = input.name || actor.name?.trim().slice(0, 24) || (session.role === "owner" ? "The owner" : "Guest");
  const ticket: Ticket = { room: input.id, name, role: session.role, start: { ...session.start } };
  return {
    token: await makeToken(env().EDGE_SECRET, ROOM_PURPOSE, ticket, 60),
    role: session.role,
    guests: session.guests,
    catalog: (await currentCatalog(db)).version,
  };
}

const own = async (tx: Db, actor: Actor, id: string) => {
  const [found] = await tx
    .select({ id: t.sharedSession.id })
    .from(t.sharedSession)
    .innerJoin(t.design, eq(t.design.id, t.sharedSession.designId))
    .where(and(eq(t.sharedSession.id, id), isNull(t.sharedSession.closedAt), mine(actor)));
  if (!found) throw notFound("session");
};

/** Changes what people with the link may do. Everyone connects again and gets the new right. */
export async function setGuests(db: Db, actor: Actor, input: { id: string; guests: Guests }) {
  await db.transaction(async (tx) => {
    await own(tx, actor, input.id);
    await tx.update(t.sharedSession).set({ guests: input.guests }).where(eq(t.sharedSession.id, input.id));
    await enqueue(tx, "room.change", { room: input.id, action: "refresh" });
  });
}

export async function endSession(db: Db, actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    await own(tx, actor, id);
    await closeRooms(tx, [id]);
  });
}

async function closeRooms(tx: Db, ids: string[]) {
  if (!ids.length) return;
  await tx.update(t.sharedSession).set({ closedAt: new Date() }).where(inArray(t.sharedSession.id, ids));
  for (const room of ids) await enqueue(tx, "room.change", { room, action: "close" });
}

/** Called before designs are deleted, or people could go on in a room nobody owns. */
export async function closeRoomsOf(tx: Db, designs: string[]) {
  if (!designs.length) return;
  const open = await tx
    .select({ id: t.sharedSession.id })
    .from(t.sharedSession)
    .where(and(inArray(t.sharedSession.designId, designs), isNull(t.sharedSession.closedAt)));
  await closeRooms(
    tx,
    open.map((s) => s.id),
  );
}

/** Tells the room on the edge. Done as a job, so it still happens when the edge is briefly away. */
export async function changeRoom(body: { room: string; action: string }, post: typeof fetch = fetch) {
  const raw = JSON.stringify({ action: body.action });
  const response = await post(new URL(`/rooms/${body.room}`, env().EDGE_URL), {
    method: "POST",
    body: raw,
    headers: { "content-type": "application/json", [SIGNATURE_HEADER]: await signBody(env().EDGE_SECRET, raw) },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`The room answered ${response.status}`);
}
