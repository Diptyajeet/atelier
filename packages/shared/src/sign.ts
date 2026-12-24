/**
 * Signed messages between the web app and the edge, and short-lived tokens.
 * Uses Web Crypto only, so the same code runs in Node, browsers and Workers.
 */
const text = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const keyFor = (secret: string) =>
  crypto.subtle.importKey("raw", text.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

export async function hmac(secret: string, message: string): Promise<string> {
  return hex(await crypto.subtle.sign("HMAC", await keyFor(secret), text.encode(message)));
}

/** Compares without revealing, through timing, how much of the value was right. */
export function sameText(a: string, b: string): boolean {
  const x = text.encode(a);
  const y = text.encode(b);
  let difference = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) difference |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return difference === 0;
}

export const SIGNATURE_HEADER = "x-atelier-signature";
const TOLERANCE = 5 * 60;

/** Signs the exact bytes of a request body together with the time. */
export async function signBody(secret: string, body: string, now = Date.now()): Promise<string> {
  const t = Math.floor(now / 1000);
  return `t=${t},v1=${await hmac(secret, `${t}.${body}`)}`;
}

export async function checkBody(
  secret: string,
  body: string,
  header: string | null,
  now = Date.now(),
): Promise<boolean> {
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header ?? "");
  if (!match) return false;
  const t = Number(match[1]);
  if (Math.abs(now / 1000 - t) > TOLERANCE) return false;
  return sameText(await hmac(secret, `${t}.${body}`), match[2]!);
}

const encode = (value: string) =>
  btoa(String.fromCharCode(...text.encode(value)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (value: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)),
  );

/** A small signed token. `purpose` stops a token made for one job being used for another. */
export async function makeToken(secret: string, purpose: string, claims: object, seconds: number, now = Date.now()) {
  const body = encode(JSON.stringify({ ...claims, p: purpose, e: Math.floor(now / 1000) + seconds }));
  return `${body}.${await hmac(secret, `${purpose}.${body}`)}`;
}

export async function readToken<T>(
  secret: string,
  purpose: string,
  token: string,
  now = Date.now(),
): Promise<T | null> {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  if (!sameText(await hmac(secret, `${purpose}.${body}`), signature)) return null;
  try {
    const claims = JSON.parse(decode(body)) as { p: string; e: number };
    return claims.p === purpose && claims.e > now / 1000 ? (claims as T) : null;
  } catch {
    return null;
  }
}
