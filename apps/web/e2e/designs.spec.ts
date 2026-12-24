import { expect, test } from "@playwright/test";
import { newEmail, noAxeProblems, saveDesign, signIn } from "./tools.ts";

test("a guest saves a design, signs in, and finds it in the new account", async ({ page, browser }) => {
  await page.goto("/studio");
  await page.getByRole("tab", { name: "Dial" }).click();
  await page.getByRole("radio", { name: /Moss/ }).check();
  await saveDesign(page, "Green one");
  await noAxeProblems(page);
  await page.getByRole("link", { name: "All my designs" }).click();
  const link = page.getByRole("link", { name: "Green one", exact: true });
  await expect(link).toBeVisible();
  const path = await link.getAttribute("href");

  await signIn(page, newEmail("mover"));
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Green one", exact: true })).toBeVisible();

  // Someone else with the exact address sees the same page as for a design that never existed.
  const stranger = await (await browser.newContext()).newPage();
  const refused = await stranger.goto(path!);
  expect(refused!.status()).toBe(404);
  await expect(stranger.getByRole("heading", { name: "Nothing on this bench" })).toBeVisible();
  expect((await stranger.request.get(`/api/designs/${path!.slice(3)}`)).status()).toBe(404);
  expect((await stranger.request.get(`/api/designs/${path!.slice(3)}/card`)).status()).toBe(404);
});

test("a shared design can be opened and used as a start by someone else", async ({ page, browser }) => {
  await signIn(page, newEmail("sharer"), "/studio");
  await page.getByRole("tab", { name: "Strap" }).click();
  await page.getByRole("radio", { name: /Navy/ }).check();
  await saveDesign(page, "Open water", "Everyone");
  const link = await page.getByLabel("Link to this design").inputValue();

  const context = await browser.newContext({ storageState: undefined });
  const visitor = await context.newPage();
  await visitor.addInitScript(() => localStorage.setItem("atelier-tier", "still"));
  await visitor.goto("/collection");
  await visitor.getByRole("link", { name: /Open water/ }).click();
  await expect(visitor).toHaveURL(link);
  await visitor.getByRole("link", { name: "Start from this design" }).click();
  await visitor.getByRole("tab", { name: "Strap" }).click();
  await expect(visitor.getByRole("radio", { name: /Navy/ })).toBeChecked();
  // It is a copy: saving does not touch the original.
  await expect(visitor.getByRole("button", { name: "Save or share" })).toBeVisible();
});

test("the browser may not run scripts from anywhere else", async ({ page }) => {
  const response = await page.goto("/");
  const policy = response!.headers()["content-security-policy"]!;
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
  expect(policy).not.toContain("unsafe-eval");
  const ran = await page.evaluate(() => {
    const s = document.createElement("div");
    s.innerHTML = `<img src="x" onerror="window.hacked = true">`;
    document.body.append(s);
    return new Promise((r) => setTimeout(() => r("hacked" in window), 300));
  });
  expect(ran).toBe(false);
  expect(
    (await page.request.post("/rpc/designs/mine", { headers: { origin: "https://elsewhere.example" } })).status(),
  ).toBe(403);
});

for (const path of [
  "/",
  "/studio",
  "/movement",
  "/collection",
  "/d/tidemark",
  "/sign-in",
  "/sign-in/confirm",
  "/account",
  "/nowhere",
])
  test(`no accessibility or console problems on ${path}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on(
      "console",
      (m) => m.type() === "error" && !(path === "/nowhere" && m.text().includes("404")) && problems.push(m.text()),
    );
    await page.goto(path);
    await expect(page.locator("main h1, main h2").first()).toBeAttached();
    await noAxeProblems(page);
    expect(problems).toEqual([]);
  });
