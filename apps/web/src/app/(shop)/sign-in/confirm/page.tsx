import type { Metadata } from "next";
import { Confirm } from "@/shop/Confirm";

export const metadata: Metadata = { title: "Finish signing in", robots: { index: false }, referrer: "no-referrer" };

export default function ConfirmPage() {
  return <Confirm />;
}
