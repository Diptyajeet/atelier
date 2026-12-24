import localFont from "next/font/local";

export const serif = localFont({
  src: "../../node_modules/@fontsource/libre-caslon-display/files/libre-caslon-display-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-serif",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});
export const sans = localFont({
  src: "../../node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-sans",
  display: "swap",
});
