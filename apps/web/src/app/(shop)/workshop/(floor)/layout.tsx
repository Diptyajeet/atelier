import type { ReactNode } from "react";
import { can } from "@atelier/domain";
import { getActor } from "@/server/context";
import { WorkshopNav } from "@/workshop/Nav";

export default async function WorkshopLayout({ children }: { children: ReactNode }) {
  const { role } = await getActor();
  return (
    <>
      <WorkshopNav log={can(role, "audit.view")} people={can(role, "role.assign")} />
      <div className="mt-8">{children}</div>
    </>
  );
}
