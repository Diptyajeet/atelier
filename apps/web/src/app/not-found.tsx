import type { Metadata } from "next";
import { Header } from "@/ui/Header";
import { NothingHere } from "@/ui/NothingHere";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main" className="px-5 pt-[12svh] md:px-10">
        <NothingHere />
      </main>
    </>
  );
}
