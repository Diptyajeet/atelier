import { getDb } from "@/server/db";
import { edgeCall, refused } from "@/server/edge-call";
import { runJob } from "@/server/orders/jobs";
import type { Job } from "@/server/outbox";
import { drainSoon } from "@/server/work";

/** The Queue consumer calls this for each job. Any answer but 2xx makes the queue try again. */
export async function POST(request: Request) {
  const job = (await edgeCall(request)) as Job | null;
  if (!job) return refused();
  await runJob(await getDb(), job);
  drainSoon();
  return Response.json({ ok: true });
}
