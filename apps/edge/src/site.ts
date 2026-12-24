import { SIGNATURE_HEADER, signBody } from "@atelier/shared";
import { secretOf, type Env } from "./env.ts";

/** Calls the web app with a signed body. Throws unless it was done, so the caller tries again. */
export async function callSite(
  env: Env,
  path: string,
  content: unknown,
  trace: string | null = null,
): Promise<Response> {
  const body = JSON.stringify(content);
  const response = await fetch(new URL(path, env.SITE_URL), {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      [SIGNATURE_HEADER]: await signBody(secretOf(env), body),
      ...(trace ? { traceparent: trace } : {}),
    },
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response;
}
