import { NextResponse, type NextRequest } from "next/server";

const dev = process.env.NODE_ENV === "development";
const origin = (url: string | undefined) => (url ? new URL(url).origin : "");
const socket = (url: string | undefined) => origin(url).replace(/^http/, "ws");

/** Gives every page its own nonce. Scripts without it do not run. */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const assets = origin(process.env.ASSET_URL ?? "http://127.0.0.1:4310");
  const edge = process.env.EDGE_URL ?? "http://localhost:4311";
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React and the 3D canvas set style attributes, which a nonce cannot cover.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${assets}`,
    "font-src 'self'",
    `connect-src 'self' ${origin(edge)} ${socket(edge)} ${origin(process.env.R2_ENDPOINT)} ${process.env.RAZORPAY_KEY_ID ? "https://*.razorpay.com" : ""}${dev ? " ws://localhost:4310" : ""}`,
    process.env.RAZORPAY_KEY_ID ? "frame-src https://api.razorpay.com https://checkout.razorpay.com" : "",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    process.env.SITE_URL?.startsWith("https:") ? "upgrade-insecure-requests" : "",
  ]
    .filter(Boolean)
    .join("; ")
    .replace(/ +/g, " ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!api|rpc|files|_next/static|_next/image|stills|collection-pictures|favicon.ico|icon|robots.txt|sitemap.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
