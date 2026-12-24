import { checkBody, readToken, ROOM_PURPOSE, SIGNATURE_HEADER, type Ticket } from "@atelier/shared";
import { getServerByName, routePartykitRequest } from "partyserver";
import { secretOf, type Env, type Job } from "./env.ts";
import { callSite } from "./site.ts";

export { Production } from "./production.ts";
export { DesignRoom } from "./room.ts";

/** The body of a request from the web app, or null when it is not from there. */
async function signed(request: Request, env: Env): Promise<string | null> {
  const raw = await request.text();
  const fine = raw.length <= 100_000 && (await checkBody(secretOf(env), raw, request.headers.get(SIGNATURE_HEADER)));
  return fine ? raw : null;
}
const refused = () => new Response("Wrong signature", { status: 401 });

/** Lets a browser into a room only from our own site and with a fresh ticket for exactly that room. */
async function mayEnter(request: Request, env: Env, room: string): Promise<Response | undefined> {
  if (request.headers.get("origin") !== (env.ROOM_ORIGIN ?? new URL(env.SITE_URL).origin))
    return new Response("Forbidden", { status: 403 });
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const ticket = await readToken<Ticket>(secretOf(env), ROOM_PURPOSE, token);
  return ticket?.room === room ? undefined : new Response("Forbidden", { status: 403 });
}

async function changeRoom(request: Request, env: Env, room: string): Promise<Response> {
  const raw = await signed(request, env);
  if (raw === null) return refused();
  const server = await getServerByName(env.DesignRoom, room);
  return server.fetch(new Request(request.url, { method: "POST", body: raw }));
}

/** The longest a queue holds a message back, in seconds. */
const LONGEST = 86_400;

async function takeJob(request: Request, env: Env): Promise<Response> {
  const raw = await signed(request, env);
  if (raw === null) return refused();
  const job = JSON.parse(raw) as Job;
  await env.JOBS.send(job, { delaySeconds: Math.min(LONGEST, Math.max(0, Math.ceil(job.delay ?? 0))) });
  return Response.json({ ok: true });
}

async function doJob(job: Job, env: Env): Promise<void> {
  if (job.topic === "wake") return void (await callSite(env, "/api/jobs/drain", {}));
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
    const room = /^\/rooms\/([\w-]{8,64})$/.exec(pathname)?.[1];
    if (room && request.method === "POST") return changeRoom(request, env, room);
    if (pathname.startsWith("/parties/"))
      return (
        (await routePartykitRequest(request, env as unknown as Cloudflare.Env, {
          onBeforeConnect: (req, lobby) => mayEnter(req, env, lobby.name),
          // Rooms only speak over a WebSocket. Changes come through /rooms, with a signature.
          onBeforeRequest: () => new Response("Not found", { status: 404 }),
        })) ?? new Response("Not found", { status: 404 })
      );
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

  /** A safety net. Work is normally sent at once, or by a wake-up message when it is due. */
  async scheduled(_event, env) {
    await callSite(env, "/api/jobs/drain", { check: true });
  },
} satisfies ExportedHandler<Env, Job>;
