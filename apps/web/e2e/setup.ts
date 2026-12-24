import { existsSync } from "node:fs";
import { resolve } from "node:path";

export default function setup() {
  if (!existsSync(resolve(import.meta.dirname, "../.next/BUILD_ID")))
    throw new Error("Run `pnpm build` first. These tests use the production build.");
}
