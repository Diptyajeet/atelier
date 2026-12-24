import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/ui/Header";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main" className="px-5 pt-[12svh] md:px-10">
        <h1 className="display max-w-[14ch] text-6xl md:text-8xl">Nothing on this bench</h1>
        <p className="mt-6 max-w-[46ch] text-soft">
          The page does not exist, or it is private. If someone sent you a link to a design, ask them to share it again.
        </p>
        <p className="mt-8 flex gap-2">
          <Link href="/studio" className="btn btn-solid">
            Open the studio
          </Link>
          <Link href="/collection" className="btn">
            See the collection
          </Link>
        </p>
      </main>
    </>
  );
}
