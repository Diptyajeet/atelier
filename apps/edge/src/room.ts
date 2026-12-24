import {
  MOST_PEOPLE,
  readToken,
  ROOM_CHANGED,
  ROOM_CLOSED,
  ROOM_PURPOSE,
  ROOM_REFUSED,
  type Pointing,
  type Presence,
  type RoomRole,
  type Ticket,
} from "@atelier/shared";
import { DESIGN_FIELDS } from "@atelier/domain";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import type { Connection, ConnectionContext, WSMessage } from "partyserver";
import { YServer } from "y-partyserver";
import * as Y from "yjs";
import { z } from "zod";
import { secretOf, type Env } from "./env.ts";

const SYNC = 0;
const AWARENESS = 1;
/** A choice is a few hundred bytes, so anything near this is not one. */
const MOST_BYTES = 16_384;
/** All history of a room. Thousands of changes fit. */
const MOST_STORED = 512_000;
const PER_SECOND = 40;
const BURST = 120;
const KEY = "design";
const fields = new Set<string>(DESIGN_FIELDS);

const pointing = z.object({
  part: z.string().regex(/^[a-zA-Z0-9]{1,24}$/),
  at: z.tuple([z.number(), z.number(), z.number()]).refine((p) => p.every((n) => Math.abs(n) < 500)),
});

interface Person {
  name: string;
  role: RoomRole;
  /** The Yjs client of this connection. Set by its first presence message and then fixed. */
  client?: number;
}
const personOf = (connection: Connection) => connection.state as unknown as Person | null;
const bytesOf = (message: WSMessage) =>
  message instanceof ArrayBuffer
    ? new Uint8Array(message)
    : new Uint8Array(
        (message as ArrayBufferView).buffer,
        (message as ArrayBufferView).byteOffset,
        (message as ArrayBufferView).byteLength,
      );

/** One shared design. Cloudflare runs exactly one of these for each session, wherever the people are. */
export class DesignRoom extends YServer {
  static override options = { hibernate: true };
  static override callbackOptions = { debounceWait: 500, debounceMaxWait: 3000 };
  private readonly budget = new Map<string, { left: number; at: number }>();

  override async onLoad() {
    const saved = await this.ctx.storage.get<Uint8Array>(KEY);
    if (saved) Y.applyUpdate(this.document, saved);
  }

  override async onSave() {
    await this.ctx.storage.put(KEY, Y.encodeStateAsUpdate(this.document));
  }

  override async onConnect(connection: Connection, context: ConnectionContext) {
    const token = new URL(context.request.url).searchParams.get("token") ?? "";
    // The Worker checked it before letting the request in. Checked again, because this class trusts nobody.
    const ticket = await readToken<Ticket>(secretOf(this.env as Env), ROOM_PURPOSE, token);
    if (!ticket || ticket.room !== this.name) return connection.close(ROOM_REFUSED, "This ticket is not valid.");
    if ([...this.getConnections()].length > MOST_PEOPLE) return connection.close(ROOM_REFUSED, "The session is full.");
    connection.setState({ name: ticket.name, role: ticket.role } satisfies Person);
    const design = this.document.getMap<string>(KEY);
    if (design.size === 0)
      this.document.transact(() => {
        for (const [field, value] of Object.entries(ticket.start)) if (fields.has(field)) design.set(field, value);
      });
    return super.onConnect(connection, context);
  }

  override isReadOnly(connection: Connection) {
    const role = personOf(connection)?.role;
    return role !== "owner" && role !== "edit";
  }

  override handleMessage(connection: Connection, message: WSMessage) {
    if (!personOf(connection)) return;
    if (typeof message === "string") return;
    if (!this.spend(connection.id)) return connection.close(ROOM_REFUSED, "Too many messages.");
    const bytes = bytesOf(message);
    if (bytes.byteLength > MOST_BYTES) return connection.close(ROOM_REFUSED, "This message is too large.");
    try {
      const decoder = decoding.createDecoder(bytes);
      const kind = decoding.readVarUint(decoder);
      if (kind === AWARENESS) {
        const clean = this.stamp(connection, decoding.readVarUint8Array(decoder));
        if (clean) super.handleMessage(connection, clean);
        return;
      }
      if (kind !== SYNC) return;
      const step = decoding.readVarUint(decoder);
      if (step !== 0) {
        const update = decoding.readVarUint8Array(decoder);
        // Two bytes is an empty answer, which every client sends when it has nothing new.
        if (this.isReadOnly(connection)) {
          if (update.byteLength > 2) this.sendCustomMessage(connection, "read-only");
          return;
        }
        if (!this.acceptable(update)) return connection.close(ROOM_REFUSED, "This change is not a design.");
      }
      super.handleMessage(connection, message);
    } catch {
      connection.close(ROOM_REFUSED, "This message cannot be read.");
    }
  }

  /** Tries the change on a copy first. Only known parts with short values may be in a design. */
  private acceptable(update: Uint8Array): boolean {
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(this.document));
    Y.applyUpdate(copy, update);
    const design = copy.getMap(KEY);
    const fine =
      [...copy.share.keys()].every((k) => k === KEY) &&
      [...design.entries()].every(([k, v]) => fields.has(k) && typeof v === "string" && v.length <= 60) &&
      design.size === fields.size &&
      Y.encodeStateAsUpdate(copy).byteLength <= MOST_STORED;
    copy.destroy();
    return fine;
  }

  /**
   * Rewrites a presence message so that it speaks only for its own connection,
   * with the name and role from the ticket. Entries about others are left out:
   * the client library repeats what it heard, and nobody may speak for someone else.
   */
  private stamp(connection: Connection, data: Uint8Array): Uint8Array | null {
    const person = personOf(connection)!;
    const decoder = decoding.createDecoder(data);
    const count = decoding.readVarUint(decoder);
    const taken = new Set(
      [...this.getConnections()].filter((c) => c.id !== connection.id).map((c) => personOf(c)?.client),
    );
    let own = person.client;
    let kept: { client: number; clock: number; state: Presence | null } | null = null;
    for (let i = 0; i < Math.min(count, MOST_PEOPLE * 2); i++) {
      const client = decoding.readVarUint(decoder);
      const clock = decoding.readVarUint(decoder);
      const state = JSON.parse(decoding.readVarString(decoder)) as { pointing?: unknown } | null;
      if (own === undefined && state !== null && !taken.has(client) && !this.document.awareness.states.has(client)) {
        own = client;
        connection.setState((before: unknown) => ({ ...(before as Person), client }));
      }
      if (client !== own) continue;
      const point = pointing.safeParse(state?.pointing);
      kept = {
        client,
        clock,
        state: state && {
          name: person.name,
          role: person.role,
          pointing: point.success ? (point.data as Pointing) : null,
        },
      };
    }
    if (!kept) return null;
    const inner = encoding.createEncoder();
    encoding.writeVarUint(inner, 1);
    encoding.writeVarUint(inner, kept.client);
    encoding.writeVarUint(inner, kept.clock);
    encoding.writeVarString(inner, JSON.stringify(kept.state));
    const outer = encoding.createEncoder();
    encoding.writeVarUint(outer, AWARENESS);
    encoding.writeVarUint8Array(outer, encoding.toUint8Array(inner));
    return encoding.toUint8Array(outer);
  }

  /** A bucket that refills steadily, so a quick burst is fine and a flood is not. */
  private spend(id: string): boolean {
    const now = Date.now();
    const bucket = this.budget.get(id) ?? { left: BURST, at: now };
    bucket.left = Math.min(BURST, bucket.left + ((now - bucket.at) / 1000) * PER_SECOND) - 1;
    bucket.at = now;
    this.budget.set(id, bucket);
    return bucket.left >= 0;
  }

  override async onClose(connection: Connection, code: number, reason: string, clean: boolean) {
    this.budget.delete(connection.id);
    await super.onClose(connection, code, reason, clean);
    // "No code" arrives as 1005, which may not be sent back. Without an answer the browser waits for seconds.
    if (code === 1005) connection.close(1000);
  }

  /** Called by the web app, through the Worker, which checked the signature. */
  override async onRequest(request: Request): Promise<Response> {
    const { action } = z.object({ action: z.enum(["close", "refresh"]) }).parse(await request.json());
    for (const connection of this.getConnections())
      connection.close(action === "close" ? ROOM_CLOSED : ROOM_CHANGED, action);
    if (action === "close") await this.ctx.storage.deleteAll();
    return Response.json({ ok: true });
  }
}
