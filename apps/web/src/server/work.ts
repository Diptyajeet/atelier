import { after } from "next/server";
import { getDb } from "./db/index.ts";
import { env } from "./env.ts";
import { runJob } from "./orders/jobs.ts";
import { drain, edgeSender, edgeWaker, planWakes, type Sender } from "./outbox.ts";

/** Through the Cloudflare Queue on a server, straight in this process on your own computer. */
export async function sender(): Promise<Sender> {
  const { EDGE_URL, JOBS } = env();
  if (JOBS === "edge") return edgeSender(EDGE_URL);
  const db = await getDb();
  return (job) => runJob(db, job);
}

const holder = globalThis as unknown as { atelierDraining?: Promise<unknown> };
/** One at a time in each process. Rows are claimed in the database, so several processes are fine too. */
export async function drainNow() {
  if (holder.atelierDraining) return;
  holder.atelierDraining = (async () => {
    const [db, send] = [await getDb(), await sender()];
    while ((await drain(db, send)) > 0);
    const { deployed, EDGE_URL, JOBS } = env();
    if (deployed && JOBS === "edge") await planWakes(db, edgeWaker(EDGE_URL));
  })().finally(() => (holder.atelierDraining = undefined));
  await holder.atelierDraining;
}

/** Sends follow-up work right after the answer has left, so nobody waits for it. */
export const drainSoon = () =>
  after(() => drainNow().catch((error: unknown) => console.error("Follow-up work will be tried again", error)));
