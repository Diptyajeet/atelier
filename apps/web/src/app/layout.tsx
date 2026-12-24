import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { sans, serif } from "@/lib/fonts";
import { siteUrl } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Atelier: design a mechanical watch", template: "%s · Atelier" },
  description:
    "Take a mechanical watch apart, choose every part of your own, and follow it through the workshop. A fictional demo.",
};

export const viewport: Viewport = {
  themeColor: "#0d0b0a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is made for its request, because each carries a new nonce for its scripts.
  await connection();
  return (
    <html lang="en-IN" data-theme="dark" className={`${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 btn btn-solid"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
