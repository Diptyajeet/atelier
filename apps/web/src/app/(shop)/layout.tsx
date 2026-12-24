import { ViewTransition, type ReactNode } from "react";
import { Footer } from "@/ui/Footer";
import { Header } from "@/ui/Header";

export default function ShopLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main id="main" className="flex-1 px-5 pt-6 md:px-10 md:pt-10">
        <ViewTransition enter="page" exit="page" default="none">
          <div>{children}</div>
        </ViewTransition>
      </main>
      <Footer />
    </div>
  );
}
