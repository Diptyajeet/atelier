import { expect, type Browser, type BrowserContextOptions, type Locator, type Page } from "@playwright/test";
import { newEmail, test } from "./tools.ts";

/** Presses Tab until the element has the focus, as someone without a mouse would. */
async function reach(page: Page, goal: Locator, most = 90) {
  for (let i = 0; i < most; i++) {
    if (await goal.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${goal}`);
}
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

async function inTier(browser: Browser, tier: string, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...options });
  await context.addInitScript((t) => localStorage.setItem("atelier-tier", t), tier);
  return context.newPage();
}
const live = (page: Page) => expect(page.locator("#stage")).toHaveAttribute("data-live", "true", { timeout: 90_000 });

test("the whole journey works with the keyboard alone", async ({ page }) => {
  await page.goto("/studio");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");

  await reach(page, page.getByRole("tab", { name: "Case", exact: true }));
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Dial", exact: true })).toBeFocused();
  await reach(page, page.getByRole("radio", { name: /^Petrol/ }));
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /^Ivory/ })).toBeChecked();

  await reach(page, page.getByRole("link", { name: "Order", exact: true }));
  await page.keyboard.press("Enter");
  await page.waitForURL("**/checkout");
  for (const [label, text] of [
    ["Email", newEmail("keys")],
    ["Full name", "Asha Rao"],
    ["Mobile number", "9876543210"],
    ["House and street", "12 Lake Road"],
    ["City", "Pune"],
    ["PIN code", "411001"],
    ["State", "Maha"],
  ] as const) {
    await reach(page, field(page, label));
    await page.keyboard.type(text);
  }
  await expect(field(page, "State")).toHaveValue("MH");
  await reach(page, page.getByRole("button", { name: /^Place order/ }));
  await page.keyboard.press("Enter");
  await page.waitForURL("**/pay/**");
  await reach(page, page.getByRole("button", { name: "Continue" }));
  await page.keyboard.press("Enter");
  await page.waitForURL("**/order/**");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("keyboard focus is always visible", async ({ page }) => {
  for (const path of ["/", "/studio", "/collection", "/checkout"]) {
    await page.goto(path);
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      const seen = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return "";
        // Hidden radio buttons show their focus on the label around them.
        const marks = [el, el.closest("label"), el.nextElementSibling, el.parentElement].filter(Boolean) as Element[];
        const shown = marks.some((m) => {
          const s = getComputedStyle(m);
          return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none";
        });
        return shown ? "" : el.outerHTML.slice(0, 160);
      });
      expect(seen, `${path}, stop ${i + 1}`).toBe("");
    }
  }
});

test("no page is wider than a phone", async ({ browser }) => {
  const page = await inTier(browser, "still", { viewport: { width: 360, height: 740 } });
  const paths = [
    "/",
    "/studio",
    "/movement",
    "/collection",
    "/d/tidemark",
    "/sign-in",
    "/checkout",
    "/account",
    "/nowhere",
  ];
  for (const path of paths) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});

for (const tier of ["still", "low", "medium", "high"])
  test(
    `the studio leads to the checkout in the ${tier} tier`,
    { tag: tier === "still" ? [] : "@3d" },
    async ({ browser }) => {
      test.skip(Boolean(process.env.CI) && ["medium", "high"].includes(tier), "CI has no graphics hardware");
      const page = await inTier(browser, tier);
      const problems: string[] = [];
      page.on("pageerror", (e) => problems.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(m.text());
      });
      await page.goto("/studio");
      if (tier !== "still") await live(page);
      await expect(page.locator("#stage")).toHaveAttribute("data-tier", tier);
      await page.getByRole("tab", { name: "Strap", exact: true }).click();
      await page.getByRole("radio", { name: /^Olive canvas/ }).check();
      // Without 3D there is one view, and no buttons for others.
      if (tier !== "still") await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(page.getByRole("radio", { name: /^Olive canvas/ })).not.toBeChecked();
      await page.getByRole("link", { name: "Order", exact: true }).click();
      await expect(page.getByText("Nothing will be charged or delivered").first()).toBeVisible();
      expect(problems).toEqual([]);
    },
  );

test(
  "with reduced motion the story changes in steps and nothing moves by itself",
  { tag: "@3d" },
  async ({ browser }) => {
    const page = await inTier(browser, "low", { reducedMotion: "reduce" });
    await page.goto("/");
    await live(page);
    const story = () =>
      page.evaluate(() => {
        const d = (window as unknown as { atelier: { reduced: boolean; introRunning: boolean } }).atelier;
        return { reduced: d.reduced, intro: d.introRunning };
      });
    await expect.poll(story).toEqual({ reduced: true, intro: false });
    const running = await page.evaluate(
      () => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length,
    );
    expect(running).toBe(0);
    for (const scene of await page.locator("[data-scene]").all()) {
      await scene.scrollIntoViewIfNeeded();
      await expect(scene).toBeInViewport();
    }
  },
);

test("the studio goes on without a connection, and says so when something needs one", async ({ page }) => {
  await page.goto("/studio");
  await page.getByRole("tab", { name: "Dial", exact: true }).click();
  await page.context().setOffline(true);
  await page.getByRole("radio", { name: /^Oxblood/ }).check();
  await page.getByRole("radio", { name: /^Guilloch/ }).check();
  await page.getByRole("button", { name: "Save or share" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Offline");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("You are offline. Your work stays in this browser.")).toBeVisible();
  await page.context().setOffline(false);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Saved" })).toBeVisible();
});

test(
  "on a slow connection the picture and the choices come before the 3D watch",
  { tag: "@3d" },
  async ({ browser }) => {
    const page = await inTier(browser, "low");
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    // Holds back the large files with the 3D code until the rest was checked.
    await page.route("**/*.js", async (route) => {
      const response = await route.fetch();
      const body = await response.body();
      if (body.length > 400_000) await held;
      await route.fulfill({ response, body });
    });
    await page.goto("/studio");
    await expect(page.locator("#stage img").first()).toBeVisible();
    await page.getByRole("tab", { name: "Dial", exact: true }).click();
    await page.getByRole("radio", { name: /^Moss/ }).check();
    await expect(page.locator("#stage")).toHaveAttribute("data-live", "false");
    release();
    await live(page);
    await expect(page.getByRole("radio", { name: /^Moss/ })).toBeChecked();
  },
);

test("a graphics driver that never answers does not hold up the page", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { value: 8 });
    Object.defineProperty(navigator, "gpu", { value: { requestAdapter: () => new Promise(() => {}) } });
  });
  await page.goto("/studio");
  await expect(page.locator("#stage")).toHaveAttribute("data-tier", "still");
});

test("a lost graphics context is drawn again", { tag: "@3d" }, async ({ browser }) => {
  const page = await inTier(browser, "low");
  await page.goto("/studio");
  await live(page);
  await page.evaluate(() =>
    document.querySelector("canvas")!.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
  );
  await expect(page.getByText("The graphics driver restarted")).toBeVisible();
  await live(page);
});
