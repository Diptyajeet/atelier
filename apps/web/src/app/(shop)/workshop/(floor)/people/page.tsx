import type { Metadata } from "next";
import { openWorkshop } from "@/server/workshop/open";
import { staff } from "@/server/workshop/people";
import { NotYours } from "@/workshop/NotYours";
import { People } from "@/workshop/People";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage() {
  const { db, actor, allowed } = await openWorkshop("/workshop/people", "role.assign");
  if (!allowed) return <NotYours role={actor.role} what="give and remove roles" />;
  return <People people={await staff(db, actor)} me={actor.userId!} />;
}
