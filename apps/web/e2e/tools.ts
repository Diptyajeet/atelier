import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test as plain } from "@playwright/test";

/** Closes every window a test opened. One left open goes on drawing its watch and slows down the tests after it. */
export const test = plain.extend<{ tidy: void }>({
  tidy: [
    async ({ browser }, use) => {
      await use();
      await Promise.all(browser.contexts().map((context) => context.close()));
    },
    { auto: true },
  ],
});

const MAIL = resolve(import.meta.dirname, "../../../.data/e2e/mail");
interface Mail {
  to: string;
  subject: string;
  lines: string[];
  sentAt: string;
}

/** Waits for a mail that the local mailer wrote to disk. */
export async function mailTo(address: string, subject: RegExp): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(async () => {
      const files = await readdir(MAIL).catch(() => []);
      const mails = await Promise.all(
        files.map(async (f) => JSON.parse(await readFile(resolve(MAIL, f), "utf8").catch(() => "{}")) as Mail),
      );
      found = mails
        .filter((m) => m.to === address && subject.test(m.subject))
        .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
      return Boolean(found);
    })
    .toBe(true);
  return found!;
}

export async function signIn(page: Page, email: string, to = "/account") {
  // Every person in these tests has an address of their own, because sign-in is limited for each address.
  const byte = () => Math.floor(Math.random() * 250) + 1;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${byte()}.${byte()}.${byte()}` });
  await page.goto(`/sign-in?to=${to}`);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page.getByRole("heading", { name: "Check your mail" })).toBeVisible();
  const mail = await mailTo(email, /sign-in link/);
  await page.goto(mail.lines.find((l) => l.startsWith("http"))!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`**${to}`);
}

export const newEmail = (name: string) => `${name}-${Math.random().toString(36).slice(2, 9)}@example.test`;

export async function noAxeProblems(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Saves the design on the bench through the dialog. */
export async function saveDesign(
  page: Page,
  name: string,
  who: "Only me" | "Anyone with the link" | "Everyone" = "Only me",
) {
  await page.getByRole("button", { name: /^(Save or share|Save changes|Share)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByRole("radio", { name: who }).check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Saved" })).toBeVisible();
}
