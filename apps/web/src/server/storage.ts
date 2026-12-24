import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

import { makeToken } from "@atelier/shared";
import { dataDir } from "./db/index.ts";
import { env } from "./env.ts";

/** Files in two places: `incoming` is private, `public` is served from the asset origin. */
export interface ObjectStore {
  /** A link that accepts one upload of exactly this type and size for a short time. */
  uploadLink(name: string, type: string, size: number): Promise<string>;
  readIncoming(name: string): Promise<Uint8Array | null>;
  dropIncoming(name: string): Promise<void>;
  publish(name: string, body: Uint8Array, type: string): Promise<void>;
  drop(name: string): Promise<void>;
}

export const LINK_SECONDS = 120;
export const SAFE_NAME = /^[a-f0-9]{32}(\.jpg)?$/;
const safe = (name: string) => {
  if (!SAFE_NAME.test(name)) throw new Error("Unsafe file name");
  return name;
};
export const localPath = (area: "incoming" | "public", name: string) => dataDir("files", area, safe(name));

const local: ObjectStore = {
  async uploadLink(name, type, size) {
    const token = await makeToken(env().EDGE_SECRET, "upload", { name: safe(name), type, size }, LINK_SECONDS);
    return `${env().SITE_URL}/files/upload?token=${token}`;
  },
  readIncoming: async (name) => readFile(localPath("incoming", name)).catch(() => null),
  dropIncoming: async (name) => rm(localPath("incoming", name), { force: true }),
  async publish(name, body) {
    await mkdir(dataDir("files", "public"), { recursive: true });
    await writeFile(localPath("public", name), body);
  },
  drop: async (name) => rm(localPath("public", name), { force: true }),
};

async function r2(): Promise<ObjectStore> {
  const { AwsClient } = await import("aws4fetch");
  const e = env();
  const client = new AwsClient({
    accessKeyId: e.R2_ACCESS_KEY_ID!,
    secretAccessKey: e.R2_SECRET_ACCESS_KEY!,
    service: "s3",
    region: "auto",
  });
  const at = (area: string, name: string) => `${e.R2_ENDPOINT}/${e.R2_BUCKET}/${area}/${safe(name)}`;
  const must = async (response: Response) => {
    if (!response.ok) throw new Error(`Storage answered ${response.status}`);
    return response;
  };
  return {
    async uploadLink(name, type, size) {
      const url = new URL(at("incoming", name));
      url.searchParams.set("X-Amz-Expires", String(LINK_SECONDS));
      // Type and length are part of the signature, so another file is refused by R2 itself.
      const signed = await client.sign(url.toString(), {
        method: "PUT",
        headers: { "content-type": type, "content-length": String(size) },
        aws: { signQuery: true, allHeaders: true },
      });
      return signed.url;
    },
    async readIncoming(name) {
      const response = await client.fetch(at("incoming", name));
      return response.status === 404 ? null : new Uint8Array(await (await must(response)).arrayBuffer());
    },
    dropIncoming: async (name) => void (await must(await client.fetch(at("incoming", name), { method: "DELETE" }))),
    publish: async (name, body, type) =>
      void (await must(
        await client.fetch(at("public", name), {
          method: "PUT",
          body: body as BodyInit,
          headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable" },
        }),
      )),
    drop: async (name) => void (await must(await client.fetch(at("public", name), { method: "DELETE" }))),
  };
}

/** A server has no folder of its own to keep files in, so without R2 it takes no pictures. */
export const takesPictures = () => Boolean(env().R2_ENDPOINT) || !env().deployed;

let store: Promise<ObjectStore> | undefined;
export const storage = (): Promise<ObjectStore> =>
  (store ??=
    env().R2_ENDPOINT && env().R2_BUCKET && env().R2_ACCESS_KEY_ID && env().R2_SECRET_ACCESS_KEY
      ? r2()
      : Promise.resolve(local));
