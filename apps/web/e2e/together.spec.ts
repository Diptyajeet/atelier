import { expect, type Browser, type Page } from "@playwright/test";
import { noAxeProblems, test } from "./tools";

const HOME = "http://localhost:4320";

/** Someone else, in a browser of their own. */
async function person(browser: Browser, name: string, tier = "still"): Promise<Page> {
  const context = await browser.newContext({
    storageState: {
      cookies: [],
      origins: [
        {
          origin: HOME,
          localStorage: [
            { name: "atelier-tier", value: tier },
            { name: "atelier-name", value: name },
          ],
        },
      ],
    },
  });
  return context.newPage();
}

async function begin(owner: Page, guests: "Change parts" | "Look and point" = "Change parts") {
  await owner.goto("/studio");
  await owner.getByRole("button", { name: /^Together/ }).click();
  await owner.getByRole("radio", { name: new RegExp(`^${guests}`) }).check();
  await owner.getByRole("button", { name: "Start", exact: true }).click();
  const link = await owner.getByLabel("Link to this session").inputValue();
  await owner.keyboard.press("Escape");
  return link;
}
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();
const option = (page: Page, name: RegExp) => page.getByRole("radio", { name });

test("two people design one watch, and undo only takes back your own choice", async ({ browser }) => {
  const [asha, ben] = [await person(browser, "Asha"), await person(browser, "Ben")];
  const link = await begin(asha);
  await ben.goto(link);
  await expect(asha.getByText("With Ben.")).toBeVisible();
  await expect(ben.getByText("With Asha.")).toBeVisible();
  await noAxeProblems(ben);

  await tab(asha, "Dial");
  await option(asha, /^Moss/).check();
  await tab(ben, "Dial");
  await expect(option(ben, /^Moss/)).toBeChecked();
  await expect(ben.getByText("Asha changed Dial colour: Moss.").first()).toBeVisible();

  await option(ben, /^Grained/).check();
  await expect(option(asha, /^Grained/)).toBeChecked();
  await asha.getByRole("button", { name: "Undo" }).click();
  await expect(option(ben, /^Moss/)).not.toBeChecked();
  await expect(option(ben, /^Grained/)).toBeChecked();

  // Only the owner orders. A guest can keep a copy.
  await expect(asha.getByRole("link", { name: "Order", exact: true })).toBeVisible();
  await expect(ben.getByRole("link", { name: "Order", exact: true })).toHaveCount(0);
  await expect(ben.getByRole("button", { name: "Save a copy" })).toBeVisible();

  // The guest's own bench was not touched.
  await ben.getByRole("link", { name: "Leave" }).click();
  await ben.waitForURL("**/studio");
  await tab(ben, "Dial");
  await expect(option(ben, /^Sunray/)).toBeChecked();
});

test("work done without a connection is merged, and choices that clash are repaired for everyone", async ({
  browser,
}) => {
  const [asha, ben] = [await person(browser, "Asha"), await person(browser, "Ben")];
  await ben.goto(await begin(asha));
  await expect(asha.getByText("With Ben.")).toBeVisible();
  await expect(ben.getByText("With Asha.")).toBeVisible();
  await tab(asha, "Dial");
  await tab(ben, "Dial");

  await ben.context().setOffline(true);
  await expect(ben.getByText("No connection. You can go on")).toBeVisible();
  // Each of these fits the watch its maker sees. Together they do not.
  await option(ben, /^Roman/).check();
  await option(asha, /^Guilloch/).check();
  await tab(ben, "Case");
  await option(ben, /^Polished/).check();

  await ben.context().setOffline(false);
  for (const page of [asha, ben]) {
    await expect(page.getByRole("heading", { name: "Two choices did not fit together" })).toBeVisible();
    await expect(page.getByText("Dial texture is now Sunray, for everyone.")).toBeVisible();
    await tab(page, "Dial");
    await expect(option(page, /^Roman/)).toBeChecked();
    await expect(option(page, /^Sunray/)).toBeChecked();
    await tab(page, "Case");
    await expect(option(page, /^Polished/)).toBeChecked();
  }
  await noAxeProblems(asha);
});

test("the owner decides who may change parts, and can end the session", async ({ browser }) => {
  const [asha, ben] = [await person(browser, "Asha"), await person(browser, "Ben")];
  const link = await begin(asha, "Look and point");
  await ben.goto(link);
  await expect(ben.getByText("You can look and point.")).toBeVisible();
  await expect(option(ben, /^Titanium/)).toBeDisabled();

  await asha.getByRole("button", { name: "Invite" }).click();
  await asha
    .getByRole("dialog")
    .getByRole("radio", { name: /^Change parts/ })
    .check();
  await expect(option(ben, /^Titanium/)).toBeEnabled();
  await option(ben, /^Titanium/).check();
  await expect(option(asha, /^Titanium/)).toBeChecked();

  await asha.getByRole("button", { name: "End the session for everyone" }).click();
  await expect(ben.getByRole("heading", { name: "This session is over" })).toBeVisible();
  await ben.reload();
  await expect(ben.getByRole("heading", { name: "This session is over" })).toBeVisible();
});

test("a pointer shows on the part it points at, from any angle", { tag: "@3d" }, async ({ browser }) => {
  const [asha, ben] = [await person(browser, "Asha", "low"), await person(browser, "Ben", "low")];
  const live = (page: Page) => expect(page.locator("#stage")).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  await ben.goto(await begin(asha));
  await live(asha);
  await live(ben);
  await expect(asha.getByText("With Ben.")).toBeVisible();
  await ben.getByRole("button", { name: "Side", exact: true }).click();

  const area = (await asha.getByLabel(/watch/i).and(asha.locator('[aria-roledescription="3D view"]')).boundingBox())!;
  await asha.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await asha.mouse.move(area.x + area.width / 2 + 4, area.y + area.height / 2);
  await expect(ben.getByRole("list", { name: "Where others point" })).toContainText(/Asha points at the/);
  await expect(ben.locator("[data-person]")).toHaveText("Asha");
  await expect(ben.locator("[data-person]")).not.toHaveCSS("opacity", "0");
});
