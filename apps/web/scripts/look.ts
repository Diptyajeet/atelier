/**
 * Takes pictures of the running app for the visual log.
 *   pnpm --filter @atelier/web look <out folder> [names] [sizes] [tier]
 * Start `pnpm dev` or `pnpm start` first. The clock and every transition are
 * held still, so two runs can be compared.
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

export const SIZES = { laptop: [1440, 900], desktop: [1920, 1080], phone: [390, 844] } as const;
type Size = keyof typeof SIZES;

const scene = (id: string) => async (page: Page) => {
  await page.evaluate((name) => {
    const el = document.querySelector<HTMLElement>(`[data-scene="${name}"]`)!;
    const top = el.getBoundingClientRect().top + scrollY;
    scrollTo({ top: name === "studio" ? top : top + (el.offsetHeight - innerHeight) / 2, behavior: "instant" });
  }, id);
};
const press =
  (name: string | RegExp, role: "tab" | "button" = "tab") =>
  (page: Page) =>
    page
      .getByRole(role, { name, exact: typeof name === "string" })
      .first()
      .click();

const pick = (name: string | RegExp) => (page: Page) =>
  page
    .getByRole("radio", { name })
    .first()
    .check({ force: true, noWaitAfter: true })
    .catch(() => 0);
const light = (name: string) => async (page: Page) => {
  await page.getByRole("button", { name: "Light" }).click();
  await page.getByRole("radio", { name }).check();
  await page.keyboard.press("Escape");
};

const VIEWS: Record<string, { path: string; steps?: ((page: Page) => Promise<unknown>)[] }> = {
  hero: { path: "/" },
  crystal: { path: "/", steps: [scene("crystal")] },
  hands: { path: "/", steps: [scene("hands")] },
  dial: { path: "/", steps: [scene("dial")] },
  movement: { path: "/", steps: [scene("movement")] },
  back: { path: "/", steps: [scene("back")] },
  handover: { path: "/", steps: [scene("studio")] },
  case: { path: "/studio", steps: [press("Case")] },
  studio: { path: "/studio" },
  face: { path: "/studio", steps: [press("Dial")] },
  engraving: {
    path: "/studio",
    steps: [press("Movement"), (p) => p.getByLabel("Engraving").fill("For Mira, 12.10.2026")],
  },
  strap: { path: "/studio", steps: [press("Strap")] },
  daylight: { path: "/studio", steps: [press("Case"), light("Daylight")] },
  evening: { path: "/studio", steps: [press("Case"), light("Evening")] },
  compare: {
    path: "/studio",
    steps: [
      press("Compare", "button"),
      press("Dial"),
      pick("Oxblood"),
      pick(/^Roman/),
      press("Case"),
      pick("Rose gold"),
      press("Front", "button"),
    ],
  },
  repair: { path: "/studio", steps: [press("Strap"), pick("Metal bracelet")] },
  works: { path: "/movement" },
};

const out = resolve(process.argv[2] ?? "../../.data/look");
const names = (process.argv[3] || Object.keys(VIEWS).join(",")).split(",");
const sizes = (process.argv[4] || "laptop").split(",") as Size[];
const tier = process.argv[5] ?? "medium";
const base = process.env.ATELIER_URL ?? "http://localhost:4310";

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.ATELIER_BROWSER ?? (process.platform === "win32" ? "chrome" : "chromium"),
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
});
try {
  for (const size of sizes) {
    const [width, height] = SIZES[size];
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: size === "phone" ? 2 : 1,
    });
    await context.addInitScript((t) => localStorage.setItem("atelier-tier", t), tier);
    const page = await context.newPage();
    page.on(
      "console",
      (m) => ["error", "warning"].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 600)),
    );
    page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 600)));
    let at = "";
    for (const name of names) {
      const view = VIEWS[name]!;
      if (at !== view.path) {
        await page.goto(base + view.path);
        await page
          .locator(tier === "still" ? '#stage[data-tier="still"]' : '#stage[data-live="true"]')
          .waitFor({ timeout: 25_000 });
        if (tier !== "still") {
          await page.evaluate(() => {
            const d = (
              window as unknown as {
                atelier: {
                  frozen: boolean;
                  wake(): void;
                  introRunning: boolean;
                  watch: { studio: { reveal: number } };
                };
              }
            ).atelier;
            d.frozen = true;
            d.wake();
          });
        }
        at = view.path;
      }
      for (const step of view.steps ?? []) await step(page);
      // A few frames so that scrolling, layout and the canvas agree.
      await page.evaluate(async (still) => {
        for (let i = 0; i < 12; i++) {
          if (!still) (window as unknown as { atelier: { wake(): void } }).atelier.wake();
          await new Promise((r) => requestAnimationFrame(r));
        }
        await Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => 0)),
        );
      }, tier === "still");
      await page.screenshot({ path: resolve(out, `${name}-${size}.png`) });
    }
    await context.close();
  }
} finally {
  await browser.close();
}
