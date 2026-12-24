import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { DEFAULT_DESIGN, DESIGN_FIELDS, PRODUCTION } from "@atelier/domain";
import {
  checkBody,
  makeToken,
  ROOM_CHANGED,
  ROOM_CLOSED,
  ROOM_PURPOSE,
  ROOM_REFUSED,
  SIGNATURE_HEADER,
  signBody,
  type Presence,
  type RoomRole,
} from "@atelier/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createTestHarness } from "wrangler";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";

const SECRET = "test-secret-for-the-edge-000000000000";
const ORIGIN = "http://studio.test";
interface Call {
  path: string;
  body: { topic?: string; body?: Record<string, string>; check?: boolean };
}
const calls: Call[] = [];
let failNext = 0;
let site: Server;
let port = 0;
let edge: ReturnType<typeof createTestHarness>;
let url: URL;

beforeAll(async () => {
  // Stands in for the web app. It checks signatures exactly as the real one does.
  site = createServer((request, response) => {
    let raw = "";
    request.on("data", (d) => (raw += d));
    request.on("end", async () => {
      const fine = await checkBody(SECRET, raw, String(request.headers[SIGNATURE_HEADER]));
      if (fine && failNext > 0) {
        failNext--;
        response.statusCode = 500;
      } else if (fine) calls.push({ path: request.url!, body: JSON.parse(raw) as Call["body"] });
      else response.statusCode = 401;
      response.end("{}");
    });
  });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  port = (site.address() as AddressInfo).port;
  edge = createTestHarness({
    root: `${import.meta.dirname}/..`,
    workers: [
      {
        configPath: "wrangler.jsonc",
        vars: { SITE_URL: `http://127.0.0.1:${port}`, STAGE_SECONDS: "0.05", ROOM_ORIGIN: ORIGIN },
        secrets: { EDGE_SECRET: SECRET },
      },
    ],
  });
  ({ url } = await edge.listen());
}, 60_000);
afterAll(async () => {
  await edge.close();
  site.close();
});

const post = async (path: string, content: unknown, secret = SECRET) => {
  const body = JSON.stringify(content);
  return fetch(new URL(path, url), {
    method: "POST",
    body,
    headers: { [SIGNATURE_HEADER]: await signBody(secret, body) },
  });
};
const until = (check: () => unknown) => expect.poll(check, { timeout: 10_000, interval: 25 });

describe("jobs", () => {
  const job = (topic: string, body: Record<string, string>) => ({ id: crypto.randomUUID(), topic, body, trace: null });

  it("refuses work that is not signed by the web app", async () => {
    expect((await post("/jobs", job("mail", {}), "another-secret")).status).toBe(401);
    expect((await post("/rooms/some-room-1", { action: "close" }, "another-secret")).status).toBe(401);
  });

  it("hands a job back to the web app, and again after a failure", async () => {
    failNext = 1;
    expect((await post("/jobs", job("mail", { order: "queue-1" }))).status).toBe(200);
    // The first try fails and the queue waits before the second.
    await expect
      .poll(() => calls.filter((c) => c.body.body?.order === "queue-1").length, { timeout: 25_000, interval: 100 })
      .toBe(1);
  }, 30_000);

  it("wakes the web app when planned work is due, and not before", async () => {
    const wakes = () => calls.filter((c) => c.path === "/api/jobs/drain").length;
    const [before, start] = [wakes(), Date.now()];
    await post("/jobs", { ...job("wake", {}), delay: 2 });
    await until(wakes).toBe(before + 1);
    expect(Date.now() - start).toBeGreaterThan(1800);
  }, 20_000);

  it("takes an order through every stage once, even when it is asked twice", async () => {
    await Promise.all([1, 2].map(() => post("/jobs", job("production.start", { order: "order-flow-1" }))));
    const stages = () => calls.filter((c) => c.body.topic === "production.advance").map((c) => c.body.body!.to);
    await until(() => stages().at(-1)).toBe("delivered");
    expect(stages()).toEqual([...PRODUCTION.map((s) => s.id), "shipped", "delivered"]);
  }, 20_000);
});

// ---- rooms

const open: YProvider[] = [];
afterEach(() => {
  for (const p of open.splice(0)) p.destroy();
});
let rooms = 0;
const newRoom = () => `room-for-test-${++rooms}`;

/** A browser in a room. `connect: false` leaves it offline. */
async function join(room: string, role: RoomRole, name: string, origin = ORIGIN) {
  const doc = new Y.Doc();
  class FromSite extends WebSocket {
    constructor(address: string) {
      super(address, { headers: { origin } } as never);
    }
  }
  const provider = new YProvider(url.host, room, doc, {
    party: "design-room",
    protocol: "ws",
    disableBc: true,
    maxBackoffTime: 200,
    connect: false,
    WebSocketPolyfill: FromSite as never,
    params: async () => ({
      token: await makeToken(SECRET, ROOM_PURPOSE, { room, role, name, start: { ...DEFAULT_DESIGN } }, 60),
    }),
  });
  open.push(provider);
  const closes: number[] = [];
  provider.on("connection-close", (event: CloseEvent) => closes.push(event.code));
  const messages: string[] = [];
  provider.on("custom-message", (m: string) => messages.push(m));
  await provider.connect();
  const design = doc.getMap<string>("design");
  const people = () =>
    [...provider.awareness.getStates().entries()]
      .filter(([id]) => id !== doc.clientID)
      .map(([, state]) => state as unknown as Presence);
  return { doc, design, provider, closes, messages, people };
}

describe("rooms", () => {
  it("starts from the saved design and shares every change", async () => {
    const room = newRoom();
    const [a, b] = await Promise.all([join(room, "owner", "Asha"), join(room, "edit", "Ben")]);
    await until(() => [a.design.size, b.design.size]).toEqual([DESIGN_FIELDS.length, DESIGN_FIELDS.length]);
    a.design.set("dialColour", "moss");
    b.design.set("strap", "navy");
    await until(() => [a.design.get("strap"), b.design.get("dialColour")]).toEqual(["navy", "moss"]);
    expect(a.design.toJSON()).toEqual(b.design.toJSON());
  });

  it("does not accept changes from viewers", async () => {
    const room = newRoom();
    const [owner, viewer] = [await join(room, "owner", "Asha"), await join(room, "view", "Vera")];
    await until(() => viewer.design.size).toBe(DESIGN_FIELDS.length);
    viewer.design.set("strap", "links");
    await until(() => viewer.messages).toContain("read-only");
    owner.design.set("metal", "bronze");
    await until(() => viewer.design.get("metal")).toBe("bronze");
    expect(owner.design.get("strap")).toBe(DEFAULT_DESIGN.strap);
    const late = await join(room, "edit", "Late");
    await until(() => late.design.get("metal")).toBe("bronze");
    expect(late.design.get("strap")).toBe(DEFAULT_DESIGN.strap);
  });

  it("merges what two people did while one was offline", async () => {
    const room = newRoom();
    const [a, b] = [await join(room, "owner", "Asha"), await join(room, "edit", "Ben")];
    await until(() => b.design.size).toBe(DESIGN_FIELDS.length);
    b.provider.disconnect();
    b.design.set("strap", "olive");
    b.design.set("hands", "leaf");
    a.design.set("dialColour", "slate");
    await b.provider.connect();
    await until(() => [a.design.get("strap"), b.design.get("dialColour")]).toEqual(["olive", "slate"]);
    expect(a.design.toJSON()).toEqual(b.design.toJSON());
  });

  it("closes on anything that is not a design, and keeps it away from others", async () => {
    const room = newRoom();
    const owner = await join(room, "owner", "Asha");
    await until(() => owner.design.size).toBe(DESIGN_FIELDS.length);
    const attempts: ((d: Awaited<ReturnType<typeof join>>) => void)[] = [
      (d) => d.design.set("price", "0"),
      (d) => d.design.set("engraving", "x".repeat(61)),
      (d) => d.design.delete("strap"),
      (d) => d.design.set("strap", { a: 1 } as never),
      (d) => d.doc.getMap("other").set("a", "b"),
      (d) => d.design.set("engraving", "x".repeat(20_000)),
      (d) => {
        for (let i = 0; i < 400; i++) d.design.set("metal", i % 2 ? "steel" : "bronze");
      },
    ];
    await Promise.all(
      attempts.map(async (attempt, i) => {
        const bad = await join(room, "edit", `Bad ${i}`);
        await until(() => bad.design.size).toBe(DESIGN_FIELDS.length);
        bad.provider.shouldConnect = false;
        attempt(bad);
        await until(() => bad.closes).toContain(ROOM_REFUSED);
      }),
    );
    expect(Object.keys(owner.design.toJSON()).sort()).toEqual([...DESIGN_FIELDS].sort());
    expect(owner.design.get("engraving")).toBe("");
    expect(owner.design.get("strap")).toBe(DEFAULT_DESIGN.strap);
  });

  it("writes names and roles itself, and lets nobody speak for someone else", async () => {
    const room = newRoom();
    const [a, b] = [await join(room, "owner", "Asha"), await join(room, "view", "Ben")];
    const at: [number, number, number] = [1, 2, 3];
    a.provider.awareness.setLocalState({ pointing: { part: "dial", at } });
    await until(() => b.people()).toEqual([{ name: "Asha", role: "owner", pointing: { part: "dial", at } }]);
    b.provider.awareness.setLocalState({ name: "Asha", role: "owner", pointing: { part: "<img>", at } });
    await until(() => a.people()).toEqual([{ name: "Ben", role: "view", pointing: null }]);
    // Ben tries to remove Asha.
    const { removeAwarenessStates } = await import("y-protocols/awareness");
    removeAwarenessStates(b.provider.awareness, [a.doc.clientID], "local");
    b.provider.awareness.setLocalState({ pointing: { part: "case", at } });
    await until(() => a.people()[0]?.pointing?.part).toBe("case");
    const c = await join(room, "view", "Cem");
    await until(() =>
      c
        .people()
        .map((p) => p.name)
        .sort(),
    ).toEqual(["Asha", "Ben"]);
  });

  it("opens only for our own site with a fresh ticket for that room", async () => {
    const room = newRoom();
    const status = async (token: string, origin = ORIGIN, target = room) =>
      (
        await edge.fetch(`/parties/design-room/${target}?token=${token}`, {
          headers: { upgrade: "websocket", origin },
        })
      ).status;
    const claims = { room, role: "owner", name: "Asha", start: { ...DEFAULT_DESIGN } };
    const good = await makeToken(SECRET, ROOM_PURPOSE, claims, 60);
    expect(await status(good)).toBe(101);
    expect(await status(good, "https://elsewhere.example")).toBe(403);
    expect(await status(good, ORIGIN, newRoom())).toBe(403);
    expect(await status(await makeToken(SECRET, ROOM_PURPOSE, claims, -1))).toBe(403);
    expect(await status(await makeToken(SECRET, "order", claims, 60))).toBe(403);
    expect(await status(await makeToken("wrong", ROOM_PURPOSE, claims, 60))).toBe(403);
    expect(await status("")).toBe(403);
  });

  it("sends everyone out when the session changes or ends", async () => {
    const room = newRoom();
    const a = await join(room, "owner", "Asha");
    await until(() => a.design.size).toBe(DESIGN_FIELDS.length);
    expect((await post(`/rooms/${room}`, { action: "refresh" })).status).toBe(200);
    await until(() => a.closes).toContain(ROOM_CHANGED);
    await until(() => a.provider.wsconnected).toBe(true);
    await post(`/rooms/${room}`, { action: "close" });
    await until(() => a.closes).toContain(ROOM_CLOSED);
  });
});
