import type { ReactNode } from "react";
import { FIRST_CATALOG } from "@atelier/domain";
import { StageHost } from "@/stage/StageHost";
import { StudioProvider } from "@/studio/StudioProvider";
import { Header } from "@/ui/Header";
import { ViewMenu } from "@/ui/ViewMenu";

/** Pages in this group share one canvas and one watch, which stay in place between them. */
export default function StageLayout({ children }: { children: ReactNode }) {
  return (
    <StageHost>
      <StudioProvider catalog={FIRST_CATALOG}>
        <Header over>
          <ViewMenu />
        </Header>
        <main id="main" className="relative z-10">
          {children}
        </main>
      </StudioProvider>
    </StageHost>
  );
}
