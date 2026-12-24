/**
 * Puts load on the rooms and on the main read endpoint of a local copy.
 *   pnpm --filter @atelier/edge load [rooms] [people in each] [seconds]
 * SITE_URL and EDGE_URL choose the copy. Without EDGE_SECRET, the one for local use signs the passes.
 */
import { DEFAULT_DESIGN } from "@atelier/domain";
import { makeToken, ROOM_PURPOSE } from "@atelier/shared";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";

const [rooms, people, seconds] = [process.argv[2] ?? 25, process.argv[3] ?? 4, process.argv[4] ?? 15].map(Number) as [
  number,
  number,
  number,
];
const SITE = process.env.SITE_URL ?? "http://localhost:4310";
const EDGE = process.env.EDGE_URL ?? "http://localhost:4311";
const SECRET = process.env.EDGE_SECRET ?? "local-only-edge-do-not-use-on-a-server";
for (const address of [SITE, EDGE])
  if (!["localhost", "127.0.0.1"].includes(new URL(address).hostname) && !process.argv.includes("--yes"))
    throw new Error(`${address} is not on this computer. Add --yes if the site is yours and you mean it.`);

/** Browsers send where they come from. Node's own socket needs to be told. */
class Socket extends WebSocket {
  constructor(address: string) {
    super(address, { headers: { origin: SITE } } as unknown as string[]);
  }
}
const at = (all: number[], q: number) => {
  const sorted = all.toSorted((a, b) => a - b);
  return +(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0).toFixed(1);
};
const summary = (all: number[]) => ({
  count: all.length,
  medianMs: at(all, 0.5),
  p95Ms: at(all, 0.95),
  p99Ms: at(all, 0.99),
});

const joining: number[] = [];
const arriving: number[] = [];
let lost = 0;
const run = Date.now().toString(36);
const all = await Promise.all(
  Array.from({ length: rooms }, async (_, r) => {
    const room = `load-${run}-${r}`;
    return Promise.all(
      Array.from({ length: people }, async (_, p) => {
        const doc = new Y.Doc();
        const provider = new YProvider(EDGE, room, doc, {
          party: "design-room",
          protocol: EDGE.startsWith("https") ? "wss" : "ws",
          connect: false,
          disableBc: true,
          WebSocketPolyfill: Socket as unknown as typeof WebSocket,
          params: async () => ({
            token: await makeToken(
              SECRET,
              ROOM_PURPOSE,
              { room, name: `P${p}`, role: "edit", start: DEFAULT_DESIGN },
              60,
            ),
          }),
        });
        const start = performance.now();
        await new Promise<void>((done, fail) => {
          const late = setTimeout(() => fail(new Error("Nobody answered within 20 seconds")), 20_000);
          provider.on("sync", (yes: boolean) => {
            if (!yes) return;
            clearTimeout(late);
            done();
          });
          provider.connect().catch(fail);
        });
        joining.push(performance.now() - start);
        provider.on("connection-close", () => lost++);
        return { doc, provider };
      }),
    );
  }),
);

// In every room someone changes a part twice a second, and the others note when it arrives.
const sent = new Map<string, number>();
let changes = 0;
for (const members of all)
  for (const { doc } of members)
    doc.getMap<string>("design").observe((event, transaction) => {
      if (transaction.local) return;
      const start = sent.get(String(event.target.get("engraving")));
      if (start) arriving.push(performance.now() - start);
    });
const timers = all.map((members, r) =>
  setInterval(() => {
    const text = `R${r} N${++changes}`;
    sent.set(text, performance.now());
    members[changes % people]!.doc.getMap<string>("design").set("engraving", text);
  }, 500),
);

// At the same time, ten readers ask for the public collection one after the other.
const reading: number[] = [];
let failed = 0;
const end = performance.now() + seconds * 1000;
await Promise.all(
  Array.from({ length: 10 }, async () => {
    while (performance.now() < end) {
      const start = performance.now();
      const answer = await fetch(`${SITE}/api/designs?limit=12`).catch(() => null);
      await answer?.arrayBuffer();
      if (answer?.ok) reading.push(performance.now() - start);
      else failed++;
    }
  }),
);
for (const timer of timers) clearInterval(timer);
const early = lost;
await new Promise((r) => setTimeout(r, 500));

console.log(JSON.stringify({ rooms, people: rooms * people, joining: summary(joining) }));
console.log(
  JSON.stringify({ changes, expected: changes * (people - 1), arriving: summary(arriving), connectionsLost: early }),
);
console.log(JSON.stringify({ reading: summary(reading), perSecond: Math.round(reading.length / seconds), failed }));
for (const { provider } of all.flat()) provider.destroy();
process.exit(failed || early || arriving.length < changes * (people - 1) ? 1 : 0);
