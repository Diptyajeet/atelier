import type { ReactNode } from "react";
import { getActor, getCatalog } from "@/server/context";
import { StageHost } from "@/stage/StageHost";
import { StudioProvider } from "@/studio/StudioProvider";
import { Header } from "@/ui/Header";
import { ViewMenu } from "@/ui/ViewMenu";

/** Pages in this group share one canvas and one watch, which stay in place between them. */
export default async function StageLayout({ children }: { children: ReactNode }) {
  const [catalog, actor] = await Promise.all([getCatalog(), getActor()]);
  return (
    <StageHost>
      <StudioProvider catalog={catalog} person={actor.userId ? { name: actor.name ?? "" } : null}>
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
