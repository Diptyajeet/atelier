import { RPCHandler } from "@orpc/server/fetch";
import { router } from "@/server/api/router";
import { drainSoon } from "@/server/work";
import { fromThisSite, openContext } from "@/server/request";

const handler = new RPCHandler(router);
const MOST = 64 * 1024;

/** The typed API for this site's own pages. Only POST, and only from this site. */
export async function POST(request: Request) {
  if (!fromThisSite(request)) return new Response("Wrong origin", { status: 403 });
  if (Number(request.headers.get("content-length")) > MOST) return new Response("Too large", { status: 413 });
  const body = await request.text();
  if (body.length > MOST) return new Response("Too large", { status: 413 });
  const { context, finish } = await openContext(request.headers);
  // Next passes a wrapped request, which other libraries cannot copy. This is a plain one.
  const plain = new Request(request.url, { method: "POST", headers: request.headers, body });
  const { response } = await handler.handle(plain, { prefix: "/rpc", context });
  drainSoon();
  return finish(response ?? new Response("Not found", { status: 404 }));
}
