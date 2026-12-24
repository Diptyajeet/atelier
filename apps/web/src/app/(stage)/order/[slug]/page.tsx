import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getActor } from "@/server/context";
import { getDb } from "@/server/db";
import { mailMode } from "@/server/mail";
import { AppError } from "@/server/errors";
import { readOrder } from "@/server/orders/read";
import { OrderPage } from "@/orders/OrderPage";

export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" };

export default async function Page({ params, searchParams }: PageProps<"/order/[slug]">) {
  const [{ slug }, { key }, db, actor] = await Promise.all([params, searchParams, getDb(), getActor()]);
  const order = await readOrder(db, actor, slug, typeof key === "string" ? key : undefined).catch((e: unknown) => {
    if (e instanceof AppError && e.code === "not_found") return null;
    throw e;
  });
  if (!order) notFound();
  return <OrderPage order={order} mail={mailMode() !== "none"} />;
}
