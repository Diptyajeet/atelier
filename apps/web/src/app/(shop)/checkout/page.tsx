import type { Metadata } from "next";
import { Checkout } from "@/orders/Checkout";
import { addresses } from "@/server/account";
import { getActor, getCatalog } from "@/server/context";
import { getDb } from "@/server/db";
import { providers } from "@/server/payments";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage() {
  const [db, actor, catalog] = await Promise.all([getDb(), getActor(), getCatalog()]);
  return (
    <>
      <h1 className="display text-6xl md:text-8xl">Checkout</h1>
      <Checkout
        catalog={catalog}
        email={actor.email ?? ""}
        saved={await addresses(db, actor)}
        providers={providers(db).map((p) => p.id)}
      />
    </>
  );
}
