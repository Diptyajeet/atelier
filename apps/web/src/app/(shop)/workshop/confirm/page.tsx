import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";
import { eq } from "drizzle-orm";
import { can } from "@atelier/domain";
import { safePath } from "@/lib/words";
import { getActor } from "@/server/context";
import { getDb, t } from "@/server/db";
import { SecondStep } from "@/workshop/SecondStep";

export const metadata: Metadata = { title: "Second step" };

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const actor = await getActor();
  const to = safePath((await searchParams).to, "/workshop");
  if (!actor.userId || !can(actor.role, "workshop.view")) notFound();
  if (actor.strong) redirect(to as Route);
  const db = await getDb();
  const [person] = await db.select({ on: t.user.twoFactorEnabled }).from(t.user).where(eq(t.user.id, actor.userId));
  return <SecondStep to={to} enrolled={Boolean(person?.on)} />;
}
