import type { Metadata } from "next";
import { can } from "@atelier/domain";
import { coupons } from "@/server/workshop/coupons";
import { openWorkshop } from "@/server/workshop/open";
import { Coupons } from "@/workshop/Coupons";

export const metadata: Metadata = { title: "Coupons" };

export default async function CouponsPage() {
  const { db, actor } = await openWorkshop("/workshop/coupons");
  const now = new Date();
  const list = (await coupons(db, actor)).map((c) => ({
    ...c,
    state: !c.active
      ? "Stopped"
      : c.endsAt < now
        ? "Ended"
        : c.maxUses !== null && c.uses >= c.maxUses
          ? "Used up"
          : "Running",
  }));
  return <Coupons list={list} mayEdit={can(actor.role, "coupon.edit")} />;
}
