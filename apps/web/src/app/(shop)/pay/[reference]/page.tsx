import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { formatPaise } from "@atelier/domain";
import { getDb, t } from "@/server/db";
import { Simulator } from "@/orders/Simulator";
import { DemoNote } from "@/ui/DemoNote";

export const metadata: Metadata = { title: "Payment simulator", robots: { index: false } };

export default async function PayPage({ params }: PageProps<"/pay/[reference]">) {
  const { reference } = await params;
  const db = await getDb();
  const [payment] = await db.select().from(t.simulatorPayment).where(eq(t.simulatorPayment.reference, reference));
  if (!payment) notFound();
  const done = payment.status === "paid" || payment.status === "refunded";
  return (
    <div className="max-w-[40rem]">
      <h1 className="display text-6xl md:text-7xl">Payment simulator</h1>
      <p className="display tabular mt-6 text-4xl">{formatPaise(payment.amount)}</p>
      <div className="mt-6">
        <DemoNote />
      </div>
      {done ? (
        <p className="mt-8">
          This payment was already made.{" "}
          <a className="link" href={payment.returnTo}>
            Go to the order
          </a>
        </p>
      ) : (
        <Simulator reference={reference} returnTo={payment.returnTo} />
      )}
    </div>
  );
}
