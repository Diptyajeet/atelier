/**
 * Photographs the watch: pnpm --filter @atelier/watch shoot <shot> [out folder] [json overrides]
 * Uses the real GPU, so what is saved is what a visitor sees.
 */
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import type { Shot } from "./entry.ts";

/** Names from shots.json. "name:{json}" changes a shot for one picture. */
const names = (process.argv[2] ?? "frame").split(";").flatMap((n) => (n.includes("{") ? [n] : n.split(",")));
const out = resolve(process.argv[3] ?? "../../.data/shots");
const extra = JSON.parse(process.argv[4] ?? "{}") as Partial<Shot>;
const shots = JSON.parse(await readFile(new URL("./shots.json", import.meta.url), "utf8")) as Record<string, Shot>;

const bundle = await build({
  entryPoints: [resolve(import.meta.dirname, "entry.ts")],
  bundle: true,
  write: false,
  format: "iife",
  target: "es2023",
});
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.ATELIER_BROWSER ?? (process.platform === "win32" ? "chrome" : "chromium"),
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--use-angle=d3d11"],
});
try {
  const page = await browser.newPage();
  page.on(
    "console",
    (m) => ["error", "warning"].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 900)),
  );
  page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 900)));
  // WebGPU needs a secure page, and localhost counts as one.
  await page.route("http://localhost:9/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><style>body{margin:0;background:#000}canvas{display:block}</style><body>",
    }),
  );
  await page.goto("http://localhost:9/");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  for (const name of names) {
    const [base, ...json] = name.split(":");
    const shot = { ...shots[base!]!, ...extra, ...(JSON.parse(json.join(":") || "{}") as Partial<Shot>) };
    await page.setViewportSize({ width: shot.width, height: shot.height });
    const started = Date.now();
    const info = await page.evaluate((s) => window.shoot(s), shot);
    if (!shot.frames) await page.screenshot({ path: resolve(out, `${base}.png`) });
    console.log(name, JSON.stringify(info), `${Date.now() - started} ms`);
  }
} finally {
  await browser.close();
}
