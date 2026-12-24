import { checkBody, SIGNATURE_HEADER } from "@atelier/shared";
import { env } from "./env.ts";

/** Reads a request that must come from the edge. Returns null when the signature is wrong or old. */
export async function edgeCall(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (raw.length > 100_000 || !(await checkBody(env().EDGE_SECRET, raw, request.headers.get(SIGNATURE_HEADER))))
    return null;
  return JSON.parse(raw || "{}") as unknown;
}
export const refused = () => new Response("Wrong signature", { status: 401 });
