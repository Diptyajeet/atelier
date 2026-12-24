import type { Metadata } from "next";
import { Studio } from "@/studio/Studio";

export const metadata: Metadata = {
  title: "Studio",
  description: "Choose the case, dial, hands, movement and strap of your watch, and see the price as you go.",
};

export default function StudioPage() {
  return <Studio alone />;
}
