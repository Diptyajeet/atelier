import { expect, test, type Page } from "@playwright/test";
import { newEmail, noAxeProblems, signIn } from "./tools.ts";
import { totp } from "./totp.ts";

/** Signs in as one of the demo staff and sets up the second step. Each account is used by one test only. */
async function open(page: Page, who: "owner" | "manager" | "maker") {
  await signIn(page, `${who}@atelier.test`, "/account");
  await page.getByRole("link", { name: "Workshop" }).click();
  await expect(page.getByRole("heading", { name: "Set up a second step" })).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  const key = await page.getByTestId("setup-key").innerText();
  await noAxeProblems(page);
  const code = page.getByLabel(/Enter the code/);
  await code.fill("000000");
  await page.getByRole("button", { name: "Open the workshop" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not right" })).toBeVisible();
  await code.fill(totp(key));
  await page.getByRole("button", { name: "Open the workshop" }).click();
  await expect(page.getByRole("heading", { name: "Board" })).toBeVisible();
}

test("the owner changes the catalogue as a draft and publishes it", async ({ page, context }) => {
  test.slow();
  await open(page, "owner");
  const nav = page.getByRole("navigation", { name: "Workshop" });
  for (const name of ["Numbers", "Orders", "Stock", "Coupons", "People", "Log", "Board", "Catalogue"]) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await noAxeProblems(page);
  }

  await page.getByRole("button", { name: "Start a draft" }).click();
  await page.locator("summary", { hasText: /^Bezel/ }).click();
  const field = page.getByRole("textbox", { name: "Description" }).and(page.locator('[value^="Two terraces"]'));
  await field.fill("Two fine terraces, cut by hand.");
  // A rule that makes a part impossible is refused with the reason.
  await page.getByRole("button", { name: "Add a rule" }).click();
  const rule = page.locator("form").filter({ hasText: "New rule" });
  await rule.getByLabel("When").first().selectOption("strap");
  await rule.getByRole("group", { name: "When" }).getByRole("checkbox", { name: "Navy canvas" }).check();
  await rule.getByRole("combobox", { name: "This part cannot be" }).selectOption("buckle");
  for (const box of await rule.getByRole("group", { name: "This part cannot be" }).getByRole("checkbox").all())
    await box.check();
  await rule.getByLabel(/Reason/).fill("No buckle at all");
  await rule.getByRole("button", { name: "Add rule" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Navy canvas can never be chosen/)).toBeVisible();
  await noAxeProblems(page);
  await page.getByLabel("Note for this version").fill("Better words");
  await expect(page.getByRole("button", { name: /^Publish version/ })).toBeDisabled();

  await page.getByRole("button", { name: /Remove rule: When strap is Navy canvas,/ }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("heading", { name: "What this draft changes" })).toBeVisible();
  const shop = await context.newPage();
  await shop.goto("/studio");
  await expect(shop.getByText("Two terraces cut into the ring.")).toBeVisible();
  await page.getByLabel("Note for this version").fill("Better words");
  await page.getByRole("button", { name: /^Publish version/ }).click();
  await expect(page.getByText("Better words")).toBeVisible();
  await shop.reload();
  await expect(shop.getByText("Two fine terraces, cut by hand.")).toBeVisible();
  await nav.getByRole("link", { name: "Log", exact: true }).click();
  await expect(page.getByText("published a catalogue").first()).toBeVisible();
});

test("a maker moves orders one stage at a time, and sees only what the role allows", async ({ page, browser }) => {
  await open(page, "maker");
  const column = (name: string) => page.getByRole("region", { name, exact: true });
  const first = column("Parts gathered").getByRole("listitem").first();
  const number = await first.getByRole("link").innerText();
  // Dropping two columns further does nothing. Dropping in the next one works.
  await first.dragTo(column("Dial finished"));
  await expect(column("Parts gathered").getByRole("link", { name: number })).toBeVisible();
  await first.dragTo(column("Case finished"));
  const card = column("Case finished").getByRole("listitem").filter({ hasText: number });
  await expect(card).toBeVisible();
  await card.getByRole("button").click();
  await expect(column("Dial finished").getByRole("link", { name: number })).toBeVisible();

  await column("Dial finished").getByRole("link", { name: number }).click();
  await expect(page.getByText("Your role does not include customer details.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await page.goto("/workshop/log");
  await expect(page.getByRole("heading", { name: "Not part of your role" })).toBeVisible();

  await page.goto("/workshop/stock");
  const row = page.getByRole("row").filter({ hasText: "Coin edge" });
  const before = Number(await row.getByRole("cell").first().innerText());
  await row.getByRole("button").click();
  await page.getByLabel("Add or remove").fill("3");
  await page.getByLabel("Reason").fill("Delivery");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row.getByRole("cell").first()).toHaveText(String(before + 3));

  const customer = await (await browser.newContext()).newPage();
  await signIn(customer, newEmail("curious"));
  await expect(customer.getByRole("link", { name: "Workshop" })).toHaveCount(0);
  expect((await customer.goto("/workshop"))!.status()).toBe(404);
  expect((await customer.goto("/workshop/confirm"))!.status()).toBe(404);
});
