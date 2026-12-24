import { expect, test, type Page } from "@playwright/test";
import { mailTo, newEmail, noAxeProblems, signIn } from "./tools.ts";

async function fillCheckout(page: Page, email: string) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Full name").fill("Asha Rao");
  await page.getByLabel("Mobile number").fill("98765 43210");
  await page.getByLabel("House and street").fill("12 Lake Road");
  await page.getByLabel("City").fill("Pune");
  await page.getByLabel("PIN code").fill("411001");
  await page.getByLabel("State", { exact: true }).selectOption("MH");
}
const place = (page: Page) => page.getByRole("button", { name: /^Place order/ }).click();

test("a guest designs, orders, pays, and follows the watch to delivery", async ({ page, browser }) => {
  const email = newEmail("guest");
  await page.goto("/studio");
  await page.getByRole("tab", { name: "Dial" }).click();
  await page.getByRole("radio", { name: /Oxblood/ }).check();
  await page.getByRole("link", { name: "Order", exact: true }).click();

  await expect(page.getByText("Nothing will be charged or delivered").first()).toBeVisible();
  await place(page);
  await expect(page.getByText("Enter an email address")).toBeVisible();
  await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
  await noAxeProblems(page);

  await fillCheckout(page, email);
  await page.getByLabel("Coupon").fill("bench10");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Coupon BENCH10")).toBeVisible();
  await expect(page.getByText(/Includes IGST 18%/)).toBeVisible();
  await place(page);

  await page.waitForURL("**/pay/**");
  await noAxeProblems(page);
  await page.getByRole("radio", { name: /repeated messages/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/order/**");
  await expect(page.getByRole("heading", { name: "Delivered" })).toBeVisible({ timeout: 45_000 });
  await noAxeProblems(page);

  const mail = await mailTo(email, /is paid/);
  await mailTo(email, /is delivered/);
  // The link in the mail opens on another device. The plain address does not.
  const other = await (await browser.newContext()).newPage();
  await other.goto(mail.lines.find((l) => l.startsWith("http"))!);
  await expect(other.getByRole("heading", { name: "Delivered" })).toBeVisible();
  expect((await other.goto(page.url()))!.status()).toBe(404);
});

test("a failed payment can be tried again, and the order can be cancelled", async ({ page }) => {
  await page.goto("/checkout");
  await page.getByRole("radio", { name: /Collect from the workshop/ }).check();
  await page.getByLabel("Email", { exact: true }).fill(newEmail("retry"));
  await page.getByLabel("Full name").fill("Asha Rao");
  await page.getByLabel("Mobile number").fill("9876543210");
  await expect(page.getByText(/Includes CGST 9%/)).toBeVisible();
  await place(page);
  await page.waitForURL("**/pay/**");
  await page.getByRole("radio", { name: /^Fail/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("The payment did not go through")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await page.waitForURL("**/pay/**");
  await page.getByRole("link", { name: "Leave without paying" }).click();
  await page.getByRole("button", { name: "Cancel this order" }).click();
  await page.getByRole("button", { name: "Cancel the order" }).click();
  await expect(page.getByRole("heading", { name: "Cancelled" })).toBeVisible();
});

test("a signed-in customer sees the order in the account and cannot delete the account while it is open", async ({
  page,
}) => {
  const email = newEmail("owner");
  await signIn(page, email, "/checkout");
  await fillCheckout(page, email);
  await place(page);
  await page.waitForURL("**/pay/**");
  await page.goto("/account");
  await expect(page.getByRole("link", { name: /AT-\d+ Waiting for payment/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByLabel(/^Type .* to confirm/).fill(email);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByText("An order is still open")).toBeVisible();
});
