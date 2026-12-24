import { ORPCError } from "@orpc/client";
import {
  changedFields,
  DESIGN_FIELDS,
  SLOT_NAMES,
  settle,
  type Catalog,
  type Change,
  type Design,
  type DesignField,
} from "@atelier/domain";
import { ROOM_CLOSED, ROOM_REFUSED, type Pointing, type Presence, type RoomRole } from "@atelier/shared/room";
import type { ActorRefFrom } from "xstate";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";
import { api } from "@/lib/api";
import { optionName, type studioMachine } from "@/studio/machine";

export type LinkStatus = "connecting" | "live" | "offline" | "ended" | "refused";
export interface Person extends Presence {
  id: number;
}
export interface LinkState {
  status: LinkStatus;
  role: RoomRole;
  guests: "edit" | "view";
  people: Person[];
  /** False until the shared design has arrived once. Before that there is nothing to work on. */
  joined: boolean;
  /** Two choices that did not fit together, and what the watch became. */
  repair: { changes: Change[]; reasons: string[] } | null;
}

const NAME_KEY = "atelier-name";
export const myName = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

export const fieldName = (field: DesignField) => (field === "engraving" ? "Engraving" : SLOT_NAMES[field]);
const valueName = (catalog: Catalog, field: DesignField, value: string) =>
  field === "engraving" ? (value ? `“${value}”` : "empty") : optionName(catalog, field, value);

/**
 * Ties the studio on this page to a shared design. Choices travel, never 3D
 * data. Work goes on without a connection and is merged when it is back.
 */
export class RoomLink {
  private readonly doc = new Y.Doc();
  private readonly shared = this.doc.getMap<string>("design");
  private readonly provider: YProvider;
  private readonly listeners = new Set<() => void>();
  private readonly stop: (() => void)[] = [];
  /** The watch on this screen after the last exchange with the shared design. */
  private shown: Design | null = null;
  private quiet = false;
  private gone = false;
  state: LinkState;

  constructor(
    private readonly id: string,
    edge: string,
    role: RoomRole,
    guests: "edit" | "view",
    private readonly studio: ActorRefFrom<typeof studioMachine>,
    private readonly catalog: Catalog,
  ) {
    this.state = { status: "connecting", role, guests, people: [], joined: false, repair: null };
    this.provider = new YProvider(edge, id, this.doc, {
      party: "design-room",
      protocol: edge.startsWith("https") ? "wss" : "ws",
      connect: false,
      // Tabs of one browser may have different rights, so everything goes through the room.
      disableBc: true,
      maxBackoffTime: 4000,
      params: () => this.ticket(),
    });
    this.provider.awareness.setLocalState({ pointing: null });

    const status = ({ status }: { status: string }) => {
      if (this.over) return;
      // "live" is said by the sync below, once the shared design has arrived.
      if (status === "disconnected") this.set({ status: "offline", people: [] });
    };
    const synced = (yes: boolean) => {
      if (yes && !this.over) {
        if (this.studio.getSnapshot().context.room !== this.state.role)
          this.studio.send({ type: "ROOM", room: this.state.role });
        this.pull();
        this.set({ status: "live", joined: true });
      }
    };
    const closed = (event: CloseEvent) => {
      if (event.code === ROOM_CLOSED) this.finish("ended");
      else if (event.code === ROOM_REFUSED) this.finish("refused");
    };
    this.provider.on("status", status);
    this.provider.on("sync", synced);
    this.provider.on("connection-close", closed);

    const people = () => {
      const all = [...this.provider.awareness.getStates()] as unknown as [number, Partial<Presence>][];
      this.set({
        people: all
          .filter(([client, p]) => client !== this.doc.clientID && typeof p.name === "string")
          .map(([client, p]) => ({ id: client, name: p.name!, role: p.role!, pointing: p.pointing ?? null }))
          .sort((a, b) => a.id - b.id),
      });
    };
    this.provider.awareness.on("change", people);

    const changed = (event: Y.YMapEvent<string>, transaction: Y.Transaction) => {
      if (transaction.origin !== this) this.pull(event);
    };
    this.shared.observe(changed);
    const { unsubscribe } = studio.subscribe((snapshot) => this.push(snapshot.context.design));
    this.stop.push(
      () => unsubscribe(),
      () => this.shared.unobserve(changed),
    );

    // A browser that knows it is offline should not wait for the socket to find out.
    const back = () => !this.over && this.connect();
    const away = () => {
      if (this.over) return;
      this.provider.disconnect();
      this.set({ status: "offline", people: [] });
    };
    window.addEventListener("online", back);
    window.addEventListener("offline", away);
    this.stop.push(
      () => window.removeEventListener("online", back),
      () => window.removeEventListener("offline", away),
    );
    // Only happens when rights were taken away while changes were on their way. Start again from what is shared.
    this.provider.on("custom-message", (message: string) => {
      if (message === "read-only") window.location.reload();
    });
    this.connect();
  }

  private get over() {
    return this.gone || this.state.status === "ended" || this.state.status === "refused";
  }

  /** The library only repeats a connection that was open before, so the first one is repeated here. */
  private connect() {
    this.provider.connect().catch(() => {
      if (this.over) return;
      this.set({ status: "offline" });
      setTimeout(() => !this.over && this.connect(), 2000);
    });
  }

  private async ticket() {
    try {
      const ticket = await api.together.ticket({ id: this.id, name: myName().slice(0, 24) });
      // Repairs depend on the catalogue, so everyone has to use the same one.
      if (ticket.catalog !== this.catalog.version) window.location.reload();
      this.set({ role: ticket.role, guests: ticket.guests });
      return { token: ticket.token };
    } catch (error) {
      if (error instanceof ORPCError && error.code === "NOT_FOUND") this.finish("ended");
      throw error;
    }
  }

  private finish(status: "ended" | "refused") {
    this.set({ status, people: [] });
    this.provider.shouldConnect = false;
    this.provider.disconnect();
  }

  /** Shows what the shared choices add up to. */
  private pull(event?: Y.YMapEvent<string>) {
    const settled = settle(this.shared.toJSON(), this.catalog);
    if (!settled) return;
    const { design, changes, reasons } = settled;
    const before = this.shown ?? this.studio.getSnapshot().context.design;
    const fields = changedFields(before, design);
    this.shown = design;
    this.set({ repair: changes.length ? { changes, reasons } : null });
    if (!fields.length) return;
    const who = event ? this.author(event) : null;
    const what = fields.map((f) => `${fieldName(f)}: ${valueName(this.catalog, f, design[f])}`).join(", ");
    this.quiet = true;
    this.studio.send({ type: "REMOTE", design, message: who ? `${who} changed ${what}.` : "" });
    this.quiet = false;
  }

  private author(event: Y.YMapEvent<string>): string | null {
    for (const [client, clock] of event.transaction.afterState) {
      if (client === this.doc.clientID || (event.transaction.beforeState.get(client) ?? 0) >= clock) continue;
      return this.state.people.find((p) => p.id === client)?.name ?? "Someone";
    }
    return null;
  }

  /** Writes what was changed on this screen. Only parts that differ, so others keep theirs. */
  private push(design: Design) {
    if (this.quiet || !this.shown || design === this.shown) return;
    if (this.state.role === "view" || this.over || !changedFields(this.shown, design).length) return;
    this.shown = design;
    this.doc.transact(() => {
      for (const field of DESIGN_FIELDS)
        if (this.shared.get(field) !== design[field]) this.shared.set(field, design[field]);
    }, this);
    // Undoing after others changed something can ask for a watch that does not fit together.
    this.pull();
  }

  /** Tells the others where this person points. */
  point(pointing: Pointing | null) {
    this.provider.awareness.setLocalState({ pointing });
  }

  rename(name: string) {
    try {
      localStorage.setItem(NAME_KEY, name.trim().slice(0, 24));
    } catch {
      return;
    }
    if (this.over) return;
    // The name is written by the room from the ticket, so a new one needs a new connection.
    this.provider.ws?.close();
  }

  private set(change: Partial<LinkState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  destroy() {
    this.gone = true;
    for (const stop of this.stop) stop();
    this.provider.destroy();
    this.doc.destroy();
  }
}
