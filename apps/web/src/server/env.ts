import { readEnv } from "@atelier/shared";
import { z } from "zod";

const LOCAL = "http://localhost:4310";
/** Known on purpose: they only protect a copy running on your own computer. */
const localSecret = (name: string) => `local-only-${name}-do-not-use-on-a-server`;
const deployed = process.env.NODE_ENV === "production" && process.env.ATELIER_LOCAL !== "1";

const secret = (name: string) => {
  const value = z.string().min(32, "needs at least 32 characters");
  return deployed ? value : value.default(localSecret(name));
};

function load() {
  const env = readEnv(
    {
      SITE_URL: z
        .url()
        .default(
          process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : LOCAL,
        ),
      /** Pictures come from another origin, so nothing in them can act as this site. */
      ASSET_URL: z.url().default("http://127.0.0.1:4310/files"),
      DATABASE_URL: deployed ? z.string().startsWith("postgres") : z.string().startsWith("postgres").optional(),
      AUTH_SECRET: secret("auth"),
      /** Shared with the edge. Signs jobs, callbacks and session tokens. */
      EDGE_SECRET: secret("edge"),
      EDGE_URL: deployed ? z.url() : z.url().default("http://localhost:4311"),
      /** Follow-up work goes through the Cloudflare Queue, or runs right here. */
      JOBS: z.enum(["edge", "here"]).default(deployed ? "edge" : "here"),
      GOOGLE_CLIENT_ID: z.string().optional(),
      GOOGLE_CLIENT_SECRET: z.string().optional(),
      RESEND_API_KEY: z.string().optional(),
      MAIL_FROM: z.string().default("Atelier <workshop@example.com>"),
      OWNER_EMAIL: z.email().optional(),
      R2_ENDPOINT: z.url().optional(),
      R2_BUCKET: z.string().optional(),
      R2_ACCESS_KEY_ID: z.string().optional(),
      R2_SECRET_ACCESS_KEY: z.string().optional(),
      SIMULATOR_SECRET: secret("simulator"),
      RAZORPAY_KEY_ID: z.string().optional(),
      RAZORPAY_KEY_SECRET: z.string().optional(),
      RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
      /** Seconds between production stages in the demo. */
      STAGE_SECONDS: z.coerce.number().min(1).default(45),
      RESERVATION_MINUTES: z.coerce.number().min(0.05).default(15),
    },
    process.env,
  );
  // A live key could move real money. This shop is fictional, so it must never start with one.
  if (env.RAZORPAY_KEY_ID && !env.RAZORPAY_KEY_ID.startsWith("rzp_test_")) {
    throw new Error("RAZORPAY_KEY_ID is not a test key. This project refuses to start with live payment keys.");
  }
  return { ...env, deployed };
}

export type Env = ReturnType<typeof load>;
let cached: Env | undefined;
export const env = (): Env => (cached ??= load());
