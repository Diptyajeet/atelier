/**
 * Measures the running site and prints one JSON line for each result.
 *   pnpm --filter @atelier/web measure [loading|drawing|memory]
 * Use a production build: ATELIER_URL=http://localhost:4320 with `node e2e/serve.ts 4320` running.
 */
import type { Browser, CDPSession, Page } from "playwright";
import { BASE, openBrowser, settle } from "./browser.ts";

const only = process.argv[2];
const print = (what: string, result: object) => console.log(JSON.stringify({ what, ...result }));

/** Slow 4G and a processor four times slower, which is what Lighthouse uses for a mid-range phone. */
async function likePhone(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  return cdp;
}

const watchVitals = () => {
  const w = window as unknown as { vitals: { lcp: number; lcpOf: string; cls: number; inp: number } };
  w.vitals = { lcp: 0, lcpOf: "", cls: 0, inp: 0 };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as unknown as { startTime: number; element?: Element; url?: string }[]) {
      w.vitals.lcp = e.startTime;
      w.vitals.lcpOf = e.url ? new URL(e.url).pathname : (e.element?.tagName ?? "");
    }
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
      if (!e.hadRecentInput) w.vitals.cls += e.value;
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as unknown as { interactionId: number; duration: number }[])
      if (e.interactionId) w.vitals.inp = Math.max(w.vitals.inp, e.duration);
  }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
};

async function loading(browser: Browser) {
  for (const path of ["/", "/studio", "/collection", "/d/tidemark"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.addInitScript("globalThis.__name = (f) => f");
    await page.addInitScript(watchVitals);
    const cdp = await likePhone(page);
    let bytes = 0;
    let atLive = 0;
    cdp.on("Network.loadingFinished", (e) => (bytes += e.encodedDataLength));
    await page.goto(BASE + path, { waitUntil: "load", timeout: 60_000 });
    const start = performance.now();
    if (path !== "/collection") {
      await page.locator('#stage[data-live="true"]').waitFor({ timeout: 60_000 });
      atLive = await page.evaluate(() => performance.now());
    } else await page.waitForLoadState("networkidle");
    const before = bytes;
    if (path === "/studio")
      for (const [tab, choice] of [
        ["Dial", "Moss"],
        ["Dial", "Grained"],
        ["Strap", "Olive canvas"],
        ["Case", "Titanium"],
      ] as const) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        await page.getByRole("radio", { name: new RegExp(`^${choice}`) }).check();
        await settle(page, 20);
      }
    const v = await page.evaluate(() => (window as unknown as { vitals: Record<string, number> }).vitals);
    print("loading", {
      path,
      lcpMs: Math.round(v.lcp!),
      lcpOf: v.lcpOf,
      cls: +v.cls!.toFixed(3),
      ...(path === "/studio" ? { slowestInputMs: Math.round(v.inp!) } : {}),
      kilobytes: Math.round(before / 1024),
      ...(atLive ? { watchReadyMs: Math.round(atLive) } : {}),
      took: Math.round(performance.now() - start),
    });
    await context.close();
  }
}

type Stats = { drawCalls: number; triangles: number; geometries: number; textures: number };
const stats = (page: Page) =>
  page.evaluate(() => (window as unknown as { atelier: { stats(): Stats | null } }).atelier.stats());

async function stage(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (f) => f; localStorage.setItem('atelier-tier', 'medium')");
  await page.goto(BASE + "/");
  await page.locator('#stage[data-live="true"]').waitFor({ timeout: 45_000 });
  return page;
}

/** The busiest frame while the watch opens, and in the other two 3D views. */
async function drawing(browser: Browser) {
  const page = await stage(browser);
  const most = await page.evaluate(async () => {
    const d = (window as unknown as { atelier: { stats(): Stats | null; wake(): void } }).atelier;
    const end = document.documentElement.scrollHeight - innerHeight;
    const top = { drawCalls: 0, triangles: 0, at: 0 };
    for (let i = 0; i <= 120; i++) {
      scrollTo({ top: (end * i) / 120, behavior: "instant" });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const s = d.stats();
      if (s && s.drawCalls > top.drawCalls) Object.assign(top, { drawCalls: s.drawCalls, at: i / 120 });
      if (s) top.triangles = Math.max(top.triangles, s.triangles);
    }
    return top;
  });
  print("drawing", { view: "story", ...most });
  for (const path of ["/movement", "/studio"]) {
    await page.goto(BASE + path);
    await page.locator('#stage[data-live="true"]').waitFor({ timeout: 45_000 });
    await settle(page, 30);
    const s = (await stats(page))!;
    print("drawing", { view: path.slice(1), drawCalls: s.drawCalls, triangles: s.triangles });
  }
  await page.context().close();
}

/** Walks through every view several times without loading the page again. Growth would show a leak. */
async function memory(browser: Browser) {
  const page = await stage(browser);
  const cdp = await page.context().newCDPSession(page);
  const nav = (name: string) =>
    page.getByRole("navigation", { name: "Main", exact: true }).getByRole("link", { name, exact: true }).click();
  for (let round = 0; round <= 4; round++) {
    if (round) {
      await nav("Movement");
      await page.waitForURL("**/movement");
      await settle(page, 20);
      await nav("Studio");
      await page.waitForURL("**/studio");
      for (const [tab, choice] of [
        ["Dial", round % 2 ? "Moss" : "Petrol"],
        ["Strap", round % 2 ? "Olive canvas" : "Tan leather"],
      ] as const) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        await page.getByRole("radio", { name: new RegExp(`^${choice}`) }).check();
        await settle(page, 30);
      }
      await nav("Collection");
      await page.waitForURL("**/collection");
      await page.locator('a[href="/d/tidemark"]').first().click();
      await page.waitForURL("**/d/tidemark");
      await page.locator('#stage[data-live="true"]').waitFor({ timeout: 45_000 });
      await settle(page, 20);
      await page.getByRole("link", { name: "Atelier", exact: true }).click();
      await page.waitForURL(BASE + "/");
      await settle(page, 20);
    }
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const s = (await stats(page))!;
    print("memory", {
      round,
      heapMb: +(usedSize / 1048576).toFixed(1),
      geometries: s.geometries,
      textures: s.textures,
      nodes: (await cdp.send("Memory.getDOMCounters")).nodes,
    });
  }
  await page.context().close();
}

const browser = await openBrowser();
try {
  for (const [name, run] of Object.entries({ loading, drawing, memory }))
    if (!only || only === name) await run(browser);
} finally {
  await browser.close();
}
