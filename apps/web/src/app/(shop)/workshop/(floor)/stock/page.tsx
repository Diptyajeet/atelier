import type { Metadata } from "next";
import { can, SLOT_NAMES, SLOTS } from "@atelier/domain";
import { getCatalog } from "@/server/context";
import { openWorkshop } from "@/server/workshop/open";
import { stockList } from "@/server/workshop/stock";
import { Stock } from "@/workshop/Stock";

export const metadata: Metadata = { title: "Stock" };

export default async function StockPage() {
  const { db, actor } = await openWorkshop("/workshop/stock");
  const catalog = await getCatalog();
  const items = (await stockList(db, actor)).map((s) => {
    const option = catalog.options.find((o) => o.slot === s.slot && o.id === s.option);
    return { ...s, slotName: SLOT_NAMES[s.slot as keyof typeof SLOT_NAMES], name: option?.name ?? s.option };
  });
  items.sort((a, b) => SLOTS.indexOf(a.slot as never) - SLOTS.indexOf(b.slot as never));
  return <Stock items={items} mayChange={can(actor.role, "stock.adjust")} />;
}
