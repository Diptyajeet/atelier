/** Starts the production build with an empty database in .data/e2e. */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const port = process.argv[2] ?? "4320";
const data = resolve(import.meta.dirname, "../../../.data/e2e");
rmSync(data, { recursive: true, force: true });
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [next, "start", "--port", port], {
  cwd: resolve(import.meta.dirname, ".."),
  stdio: "inherit",
  env: {
    ...process.env,
    ATELIER_LOCAL: "1",
    ATELIER_DATA: data,
    SITE_URL: `http://localhost:${port}`,
    ASSET_URL: `http://127.0.0.1:${port}/files`,
    STAGE_SECONDS: "1",
    EDGE_URL: `http://localhost:${Number(port) + 1}`,
    // Orders are worked on in this process. The queue has tests of its own in apps/edge.
    JOBS: "here",
  },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
