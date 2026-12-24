import { passkey } from "@better-auth/passkey";
import { isRole } from "@atelier/domain";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { magicLink, twoFactor } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { GUEST_COOKIE, guestHash, nobody, type Actor } from "./actor.ts";
import { getDb, type Db } from "./db/index.ts";
import * as t from "./db/schema.ts";
import { claimGuest } from "./designs.ts";
import { env } from "./env.ts";
import { mailer, mailMode } from "./mail.ts";

const STRONG_FOR = 12 * 3600_000;
const strongNow = (at: Date | string | null | undefined) =>
  Boolean(at) && Date.now() - new Date(at!).getTime() < STRONG_FOR;
const cookie = (header: string | null | undefined, name: string) =>
  header
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Changing the second step needs the second step, or a stolen mailbox could remove it. */
const GUARDED = new Set(["/two-factor/disable", "/two-factor/generate-backup-codes", "/two-factor/view-backup-codes"]);
const VERIFIED = new Set(["/two-factor/verify-totp", "/two-factor/verify-backup-code"]);

function create(db: Db) {
  const e = env();
  const site = new URL(e.SITE_URL);
  return betterAuth({
    appName: "Atelier",
    baseURL: e.SITE_URL,
    secret: e.AUTH_SECRET,
    trustedOrigins: [site.origin],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: t.user,
        session: t.session,
        account: t.account,
        verification: t.verification,
        passkey: t.passkey,
        twoFactor: t.twoFactor,
        rateLimit: t.authRateLimit,
      },
    }),
    user: { additionalFields: { role: { type: "string", required: false, defaultValue: "customer", input: false } } },
    session: {
      expiresIn: 30 * 24 * 3600,
      additionalFields: { secondFactorAt: { type: "date", required: false, input: false } },
    },
    socialProviders:
      e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET
        ? { google: { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET } }
        : {},
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
      customRules: { "/get-session": false, "/two-factor/*": { window: 60, max: 6 } },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              role:
                e.OWNER_EMAIL && user.emailVerified && user.email === e.OWNER_EMAIL.toLowerCase()
                  ? "owner"
                  : "customer",
            },
          }),
        },
      },
      session: {
        create: {
          after: async (session, context) => {
            // Work saved before signing in moves into the account, whichever way was used to sign in.
            const guest = guestHash(
              cookie(context?.request?.headers.get("cookie") ?? context?.headers?.get("cookie"), GUEST_COOKIE),
            );
            if (guest) await claimGuest(db, session.userId, guest);
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!GUARDED.has(ctx.path)) return;
        const actor = await actorFor(db, ctx.headers ?? new Headers());
        if (!actor.strong) throw new APIError("FORBIDDEN", { message: "Confirm the second step first." });
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (!VERIFIED.has(ctx.path) || ctx.context.returned instanceof APIError) return;
        const token = ctx.context.newSession?.session.token ?? ctx.context.session?.session.token;
        if (token) await db.update(t.session).set({ secondFactorAt: new Date() }).where(eq(t.session.token, token));
      }),
    },
    plugins: [
      magicLink({
        expiresIn: 600,
        storeToken: "hashed",
        sendMagicLink: async ({ email, token, url }) => {
          if (mailMode() === "none")
            throw new APIError("FORBIDDEN", { message: "Sign-in links are off on this copy." });
          // The mail opens a page with a button. Mail scanners follow links, and would use this one up.
          const back = new URL(url).searchParams.get("callbackURL") ?? "/account";
          const link = new URL("/sign-in/confirm", e.SITE_URL);
          link.hash = new URLSearchParams({ token, to: back }).toString();
          await mailer().send({
            to: email,
            subject: "Your sign-in link for Atelier",
            lines: [
              "Use this link to sign in. It works once, for ten minutes.",
              link.toString(),
              "If you did not ask for it, you can ignore this message.",
            ],
          });
        },
      }),
      passkey({ rpID: site.hostname, rpName: "Atelier", origin: site.origin }),
      twoFactor({ issuer: "Atelier", allowPasswordless: true }),
    ],
    advanced: {
      // Said out loud, because the library turns these off by itself when it sees a test run.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      cookiePrefix: "atelier",
      database: { generateId: () => crypto.randomUUID() },
    },
    telemetry: { enabled: false },
  });
}

const holder = globalThis as unknown as { atelierAuth?: { db: Db; auth: ReturnType<typeof create> } };
export async function getAuth(db?: Db) {
  const used = db ?? (await getDb());
  if (holder.atelierAuth?.db !== used) holder.atelierAuth = { db: used, auth: create(used) };
  return holder.atelierAuth.auth;
}

/** Works out who is asking from the cookies of a request. */
export async function actorFor(db: Db, headers: Headers): Promise<Actor> {
  const guest = guestHash(cookie(headers.get("cookie"), GUEST_COOKIE));
  const auth = await getAuth(db);
  const found = await auth.api.getSession({ headers });
  if (!found) return { ...nobody, guest };
  const { user, session } = found;
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: isRole(user.role) ? user.role : "customer",
    strong: strongNow(session.secondFactorAt),
    guest,
  };
}
