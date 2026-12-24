import type { Metadata } from "next";
import { getActor } from "@/server/context";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { readSession } from "@/server/together";
import { SessionOver } from "@/together/SessionOver";
import { SharedStudio } from "@/together/SharedStudio";

/** Only for people with the link, so it is kept out of search engines. */
export const metadata: Metadata = { title: "Design together", robots: { index: false }, referrer: "no-referrer" };

export default async function TogetherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await readSession(await getDb(), await getActor(), id).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "not_found") return null;
    throw error;
  });
  if (!session) return <SessionOver />;
  return <SharedStudio key={id} session={session} edge={env().EDGE_URL} />;
}
