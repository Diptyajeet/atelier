import { checkBody, SIGNATURE_HEADER } from "@atelier/shared";
import { secretOf, type Env, type Job } from "./env.ts";
import { callSite } from "./site.ts";

export { Production } from "./production.ts";

async function takeJob(request: Request, env: Env): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 100_000 || !(await checkBody(secretOf(env), raw, request.headers.get(SIGNATURE_HEADER))))
    return new Response("Wrong signature", { status: 401 });
  await env.JOBS.send(JSON.parse(raw) as Job);
  return Response.json({ ok: true });
}

async function doJob(job: Job, env: Env): Promise<void> {
  if (job.topic !== "production.start") return void (await callSite(env, "/api/jobs/run", job, job.trace));
  const order = job.body.order!;
  // The id is the order, so a repeated message finds the running workflow instead of starting another.
  try {
    await env.PRODUCTION.create({ id: order, params: { order, trace: job.trace } });
  } catch (error) {
    const running = await env.PRODUCTION.get(order).catch(() => null);
    if (!running) throw error;
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/jobs" && request.method === "POST") return takeJob(request, env);
    if (pathname === "/health") return Response.json({ ok: true });
    return new Response("Not found", { status: 404 });
  },

  async queue(batch, env) {
    await Promise.all(
      batch.messages.map(async (message) => {
        try {
          await doJob(message.body, env);
          message.ack();
        } catch (error) {
          console.error(`Job ${message.body.topic} failed`, String(error));
          message.retry({ delaySeconds: Math.min(600, 5 * 2 ** message.attempts) });
        }
      }),
    );
  },

  async scheduled(event, env) {
    await callSite(env, "/api/jobs/drain", { check: event.cron === "7 * * * *" });
  },
} satisfies ExportedHandler<Env, Job>;
