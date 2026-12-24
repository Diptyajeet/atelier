import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dataDir } from "./db/index.ts";
import { env } from "./env.ts";

export interface Mail {
  to: string;
  subject: string;
  /** Plain paragraphs. A line that is only a link becomes a button. */
  lines: string[];
  /** Sent once for each key, even if a job runs twice. */
  key?: string;
}
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const isLink = (line: string) => /^https?:\/\/\S+$/.test(line);

export function html(mail: Mail): string {
  const body = mail.lines
    .map((line) =>
      isLink(line)
        ? `<p style="margin:28px 0"><a href="${escape(line)}" style="background:#1c1916;color:#f4f0e8;padding:13px 22px;text-decoration:none;display:inline-block">${line.includes("/sign-in/") ? "Sign in" : "Open"}</a></p>`
        : `<p style="margin:0 0 14px">${escape(line)}</p>`,
    )
    .join("");
  return `<!doctype html><html lang="en"><body style="margin:0;background:#eae4d9;color:#1c1916;font:16px/1.55 Helvetica,Arial,sans-serif"><div style="max-width:520px;margin:0 auto;padding:40px 24px"><p style="font:28px Georgia,serif;margin:0 0 28px">Atelier</p>${body}<p style="margin:32px 0 0;font-size:13px;color:#5f584e">Atelier is a fictional shop made as a demo. Nothing is sold, charged or delivered.</p></div></body></html>`;
}

/** Prints mail and keeps a copy in .data/mail, so signing in works without a mail account. */
const local: Mailer = {
  async send(mail) {
    const folder = dataDir("mail");
    await mkdir(folder, { recursive: true });
    const name = (mail.key ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`).replace(/[^\w-]/g, "_");
    await writeFile(
      resolve(folder, `${name}.json`),
      JSON.stringify({ ...mail, sentAt: new Date().toISOString() }, null, 2),
    );
    console.log(`\n  Mail to ${mail.to}: ${mail.subject}\n  ${mail.lines.join("\n  ")}\n`);
  },
};

const resend = (key: string, from: string): Mailer => ({
  async send(mail) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        ...(mail.key ? { "idempotency-key": mail.key } : {}),
      },
      body: JSON.stringify({
        from,
        to: mail.to,
        subject: mail.subject,
        text: mail.lines.join("\n\n"),
        html: html(mail),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Mail was refused with status ${response.status}`);
  },
});

/** A deployed copy without a mail account. Orders go on, and the sign-in page says that links are off. */
const none: Mailer = {
  send: async () => {},
};
/** How mail leaves: really, into the terminal of your own computer, or not at all. */
export const mailMode = (): "sent" | "local" | "none" =>
  env().RESEND_API_KEY ? "sent" : env().deployed ? "none" : "local";

let replaced: Mailer | null = null;
/** Lets tests read what would have been sent. */
export const replaceMailer = (other: Mailer | null) => void (replaced = other);

export function mailer(): Mailer {
  if (replaced) return replaced;
  const { RESEND_API_KEY, MAIL_FROM, deployed } = env();
  if (RESEND_API_KEY) return resend(RESEND_API_KEY, MAIL_FROM);
  if (deployed) return none;
  return local;
}
