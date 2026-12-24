import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { checkBody, SIGNATURE_HEADER, signBody } from "@atelier/shared";
import { z } from "zod";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { env } from "../env.ts";
import { currentTrace } from "../trace.ts";
import { AppError, notFound } from "../errors.ts";
import { enqueue } from "../outbox.ts";
import type { News, PaymentProvider } from "./types.ts";

const message = z.object({
  event: z.string().max(80),
  type: z.string().max(40),
  reference: z.string().max(60),
  status: z.enum(["pending", "paid", "failed", "refunded"]),
  amount: z.number().int(),
});

/** Ways a payment can go. `quiet` answers the visitor but never tells the shop, as if the message got lost. */
export const OUTCOMES = ["success", "failure", "delay", "duplicate", "reversed", "quiet"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const simulator = (db: Db): PaymentProvider => ({
  id: "simulator",
  async start({ slug, amount }) {
    const reference = `sim_${randomBytes(12).toString("hex")}`;
    await db.insert(t.simulatorPayment).values({ reference, amount, returnTo: `/order/${slug}` });
    return { reference };
  },
  action: ({ reference }) => ({ kind: "redirect", url: `/pay/${reference}` }),
  async read(raw, headers) {
    if (!(await checkBody(env().SIMULATOR_SECRET, raw, headers.get(SIGNATURE_HEADER)))) return null;
    const parsed = message.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : "skip";
  },
  async refund({ reference }) {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(t.simulatorPayment)
        .set({ status: "refunded" })
        .where(and(eq(t.simulatorPayment.reference, reference), eq(t.simulatorPayment.status, "paid")))
        .returning();
      if (row)
        await enqueue(tx, "simulator.callback", { reference, event: `${reference}:refunded`, status: "refunded" });
    });
  },
  async status(reference) {
    const [row] = await db.select().from(t.simulatorPayment).where(eq(t.simulatorPayment.reference, reference));
    return row ? { status: row.status, amount: row.amount } : null;
  },
});

/** The visitor chose on the simulator's page how the payment should go. */
export async function simulate(db: Db, reference: string, outcome: Outcome): Promise<{ returnTo: string }> {
  return db.transaction(async (tx) => {
    const status = outcome === "failure" ? "failed" : "paid";
    const [row] = await tx
      .update(t.simulatorPayment)
      .set({ status })
      .where(
        and(eq(t.simulatorPayment.reference, reference), inArray(t.simulatorPayment.status, ["pending", "failed"])),
      )
      .returning();
    if (!row) {
      const [known] = await tx.select().from(t.simulatorPayment).where(eq(t.simulatorPayment.reference, reference));
      if (!known) throw notFound("payment");
      throw new AppError("conflict", "This payment was already made.");
    }
    const tell = (news: string, seconds = 0, event = `${reference}:${news}`) =>
      enqueue(tx, "simulator.callback", { reference, event, status: news }, seconds);
    if (outcome === "delay") await tell("paid", 12);
    else if (outcome === "reversed") {
      // The good news first, then an older failure that took a detour.
      await tell("paid");
      await tell("failed", 2);
    } else if (outcome !== "quiet") {
      await tell(status);
      if (outcome === "duplicate") for (const seconds of [0, 1, 3]) await tell(status, seconds);
    }
    return { returnTo: row.returnTo };
  });
}

/** Sends one signed message to the shop, exactly as an outside provider would. */
export async function sendCallback(
  db: Db,
  news: { reference: string; event: string; status: string },
  post: typeof fetch = fetch,
) {
  const [row] = await db.select().from(t.simulatorPayment).where(eq(t.simulatorPayment.reference, news.reference));
  if (!row) return;
  const body = JSON.stringify({ ...news, type: `payment.${news.status}`, amount: row.amount } satisfies Omit<
    News,
    "status"
  > & { status: string });
  const trace = currentTrace();
  const response = await post(new URL("/api/webhooks/simulator", env().SITE_URL), {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      [SIGNATURE_HEADER]: await signBody(env().SIMULATOR_SECRET, body),
      ...(trace ? { traceparent: trace } : {}),
    },
  });
  if (!response.ok) throw new Error(`The shop answered ${response.status}`);
}
