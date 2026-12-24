import { readFile } from "node:fs/promises";
import { env } from "@/server/env";
import { localPath, SAFE_NAME } from "@/server/storage";

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  // Pictures are only served from the asset address, never from the site itself.
  const right = request.headers.get("host") === new URL(env().ASSET_URL).host;
  const body =
    !env().R2_ENDPOINT && right && SAFE_NAME.test(name)
      ? await readFile(localPath("public", name)).catch(() => null)
      : null;
  if (!body) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "cross-origin",
    },
  });
}
