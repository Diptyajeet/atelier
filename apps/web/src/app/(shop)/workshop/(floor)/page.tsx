import type { Metadata } from "next";
import { can } from "@atelier/domain";
import { getCatalog } from "@/server/context";
import { board } from "@/server/workshop/board";
import { openWorkshop } from "@/server/workshop/open";
import { Board } from "@/workshop/Board";

export const metadata: Metadata = { title: "Board" };

export default async function BoardPage() {
  const { db, actor } = await openWorkshop("/workshop");
  const catalog = await getCatalog();
  const cards = (await board(db, actor)).map((c) => ({
    ...c,
    looks: (["metal", "dialColour", "strap"] as const).map(
      (slot) => catalog.options.find((o) => o.slot === slot && o.id === c.selection[slot])?.name ?? c.selection[slot],
    ),
  }));
  return (
    <Board cards={cards} mayMove={can(actor.role, "order.advance")} today={new Date().toISOString().slice(0, 10)} />
  );
}
