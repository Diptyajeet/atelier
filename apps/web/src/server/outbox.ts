import { and, asc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { SIGNATURE_HEADER, signBody } from "@atelier/shared";
import type { Db } from "./db/index.ts";
import * as t from "./db/schema.ts";
import { env } from "./env.ts";
import { currentTrace } from "./trace.ts";

export interface Topics {
  /** One mail about an order. The kind is part of its key, so it is sent once. */
  mail: { order: string; kind: "confirmed" | "shipped" | "delivered" | "expired" | "refunded" | "cancelled" };
  "order.expire": { order: string };
  "production.start": { order: string };
  /** One stage, when no Workflow is running to do the waiting. */
  "production.step": { order: string; to: string };
  /** One stage, asked for by the Workflow, which does its own waiting. */
  "production.advance": { order: string; to: string };
  "payment.refund": { payment: string };
  /** A shared session that ended, or whose rights changed. */
  "room.change": { room: string; action: "close" | "refresh" };
  "simulator.callback": { reference: string; event: string; status: string };
}
export type Topic = keyof Topics;
export type Job = { [K in Topic]: { id: string; topic: K; body: Topics[K]; trace: string | null } }[Topic];

/** Always called with the transaction of the change that causes the work. */
export async function enqueue<K extends Topic>(tx: Db, topic: K, body: Topics[K], delaySeconds = 0) {
  await tx.insert(t.outbox).values({
    topic,
    body,
    trace: currentTrace(),
    ...(delaySeconds ? { availableAt: new Date(Date.now() + delaySeconds * 1000) } : {}),
  });
}

/** Where a job goes once it is due. */
export type Sender = (job: Job) => Promise<void>;

/** Hands a job to the Cloudflare Queue through the edge. */
export const edgeSender =
  (url: string): Sender =>
  (job) =>
    toEdge(url, job);
export const edgeWaker = (url: string) => (seconds: number) =>
  toEdge(url, { id: "wake", topic: "wake", body: {}, trace: null, delay: seconds });

async function toEdge(url: string, job: object): Promise<void> {
  const body = JSON.stringify(job);
  const response = await fetch(new URL("/jobs", url), {
    method: "POST",
    body,
    headers: { "content-type": "application/json", [SIGNATURE_HEADER]: await signBody(env().EDGE_SECRET, body) },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`The edge answered ${response.status}`);
}

/**
 * Asks the edge to wake this site when work that was just planned is due. Without it, a timer would
 * have to look every minute, and a hosted database could never sleep.
 */
export async function planWakes(db: Db, wake: (seconds: number) => Promise<void>): Promise<number> {
  const planned = await db
    .select({ seconds: sql<number>`ceil(extract(epoch from ${t.outbox.availableAt} - now()))::int` })
    .from(t.outbox)
    .where(
      and(
        isNull(t.outbox.doneAt),
        gt(t.outbox.availableAt, sql`now()`),
        eq(t.outbox.attempts, 0),
        gt(t.outbox.createdAt, sql`now() - interval '1 minute'`),
      ),
    );
  // Work due in the same second needs one wake-up.
  const moments = [...new Set(planned.map((p) => p.seconds + 1))];
  for (const seconds of moments) await wake(seconds);
  return moments.length;
}

const LEASE = 60_000;
const MOST = 10;

/**
 * Sends everything that is due. Several workers can run this together: each row
 * is claimed for a minute, and a claim that is never finished becomes due again.
 */
export async function drain(db: Db, send: Sender, batch = 25): Promise<number> {
  const claimed = await db.transaction(async (tx) => {
    const due = await tx
      .select({ id: t.outbox.id })
      .from(t.outbox)
      .where(and(isNull(t.outbox.doneAt), lte(t.outbox.availableAt, sql`now()`), sql`${t.outbox.attempts} < ${MOST}`))
      .orderBy(asc(t.outbox.availableAt), asc(t.outbox.id))
      .limit(batch)
      .for("update", { skipLocked: true });
    if (!due.length) return [];
    return tx
      .update(t.outbox)
      .set({ attempts: sql`${t.outbox.attempts} + 1`, availableAt: new Date(Date.now() + LEASE) })
      .where(
        inArray(
          t.outbox.id,
          due.map((d) => d.id),
        ),
      )
      .returning();
  });
  for (const row of claimed.sort((a, b) => a.id - b.id)) {
    try {
      await send({ id: String(row.id), topic: row.topic, body: row.body, trace: row.trace } as unknown as Job);
      await db.update(t.outbox).set({ doneAt: new Date(), lastError: null }).where(eq(t.outbox.id, row.id));
    } catch (error) {
      // Tries again after 2, 4, 8 … seconds, up to ten minutes.
      const wait = Math.min(600, 2 ** row.attempts) * 1000;
      await db
        .update(t.outbox)
        .set({ availableAt: new Date(Date.now() + wait), lastError: String(error).slice(0, 500) })
        .where(eq(t.outbox.id, row.id));
    }
  }
  return claimed.length;
}
