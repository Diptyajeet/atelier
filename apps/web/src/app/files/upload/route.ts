import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { readToken } from "@atelier/shared";
import { env } from "@/server/env";
import { localPath } from "@/server/storage";

/** Stands in for R2 on your own computer. A server with R2 settings never uses it. */
export async function PUT(request: Request) {
  if (env().R2_ENDPOINT) return new Response(null, { status: 404 });
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const allowed = await readToken<{ name: string; type: string; size: number }>(env().EDGE_SECRET, "upload", token);
  if (!allowed) return new Response("This upload link is not valid any more.", { status: 403 });
  if (
    request.headers.get("content-type") !== allowed.type ||
    Number(request.headers.get("content-length")) !== allowed.size
  )
    return new Response("This is not the file the link was made for.", { status: 400 });
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.length !== allowed.size) return new Response("Wrong size", { status: 400 });
  const path = localPath("incoming", allowed.name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
  return new Response(null, { status: 200 });
}
