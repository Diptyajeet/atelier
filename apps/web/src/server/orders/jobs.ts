import { eq } from "drizzle-orm";
import { nextStage, type OrderState } from "@atelier/domain";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";
import { mailer } from "../mail.ts";
import { enqueue, type Job } from "../outbox.ts";
import { providerById } from "../payments/index.ts";
import { sendCallback } from "../payments/simulator.ts";
import { changeRoom } from "../together.ts";
import { inTrace } from "../trace.ts";
import { advance, expireOrder } from "./change.ts";
import { orderMail } from "./mails.ts";

/** Does one job. Every job can run twice without harm, because queues deliver at least once. */
export const runJob = (db: Db, job: Job, post: typeof fetch = fetch): Promise<void> =>
  inTrace(`job ${job.topic}`, job.trace, async () => {
    switch (job.topic) {
      case "mail": {
        const [order] = await db.select().from(t.order).where(eq(t.order.id, job.body.order));
        // An account that was deleted in the meantime has no address any more.
        if (order && !order.demo && order.email.includes("@"))
          await mailer().send(await orderMail(order, job.body.kind));
        return;
      }
      case "order.expire":
        await expireOrder(db, job.body.order);
        return;
      case "production.advance":
        return step(db, job.body.order, job.body.to as OrderState);
      case "production.start":
      case "production.step": {
        const [order] = await db.select().from(t.order).where(eq(t.order.id, job.body.order));
        if (!order) return;
        if (job.topic === "production.step") await step(db, order.id, job.body.to as OrderState);
        const [now] = await db.select({ state: t.order.state }).from(t.order).where(eq(t.order.id, order.id));
        const to = nextStage(now!.state as OrderState);
        if (to) await enqueue(db, "production.step", { order: order.id, to }, env().STAGE_SECONDS);
        return;
      }
      case "payment.refund": {
        const [payment] = await db.select().from(t.payment).where(eq(t.payment.id, job.body.payment));
        if (payment?.status === "paid") await providerById(db, payment.provider)?.refund(payment);
        return;
      }
      case "room.change":
        return changeRoom(job.body, post);
      case "simulator.callback":
        return sendCallback(db, job.body, post);
    }
  });

/** One stage of the demo workshop. Someone at the board may have been faster, and that is fine. */
export async function step(db: Db, order: string, to: OrderState): Promise<void> {
  try {
    await advance(db, order, to, "workshop");
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }
}
