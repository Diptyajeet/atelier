import type { Metadata } from "next";
import { can } from "@atelier/domain";
import { readCatalogue } from "@/server/workshop/catalogue";
import { openWorkshop } from "@/server/workshop/open";
import { Catalogue } from "@/workshop/Catalogue";

export const metadata: Metadata = { title: "Catalogue" };

export default async function CataloguePage() {
  const { db, actor } = await openWorkshop("/workshop/catalogue");
  const data = await readCatalogue(db, actor);
  return (
    <Catalogue {...data} mayEdit={can(actor.role, "catalog.edit")} mayPublish={can(actor.role, "catalog.publish")} />
  );
}
