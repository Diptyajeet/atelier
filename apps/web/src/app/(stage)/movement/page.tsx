import type { Metadata } from "next";
import { Works } from "@/story/Works";

export const metadata: Metadata = {
  title: "Movement",
  description:
    "See a mechanical movement run: the mainspring, the wheels, the escapement and the balance, at their true ratios.",
};

export default function MovementPage() {
  return <Works />;
}
