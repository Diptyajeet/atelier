import "server-only";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";
import { can, type Action } from "@atelier/domain";
import { getActor } from "../context.ts";
import { getDb } from "../db/index.ts";

/**
 * The first line of every workshop page. Strangers see "not found", staff are asked for the second step.
 * The services check again, so this only decides which page is shown.
 */
export async function openWorkshop(path: string, action: Action = "workshop.view") {
  const actor = await getActor();
  if (!can(actor.role, "workshop.view")) notFound();
  if (!actor.strong) redirect(`/workshop/confirm?to=${encodeURIComponent(path)}` as Route);
  return { actor, db: await getDb(), allowed: can(actor.role, action) };
}
