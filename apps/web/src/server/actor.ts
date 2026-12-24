import { createHash, randomBytes } from "node:crypto";
import { can, type Action, type Role } from "@atelier/domain";
import { AppError } from "./errors.ts";

/** Whoever is asking. Every service takes one, so no check can be forgotten in a route. */
export interface Actor {
  userId: string | null;
  email: string | null;
  name: string | null;
  role: Role;
  /** Passed the second step in this session within the last 12 hours. */
  strong: boolean;
  /** Hash of the guest cookie. */
  guest: string | null;
}

export const GUEST_COOKIE = "atelier_guest";
export const newGuest = () => randomBytes(24).toString("base64url");
export const guestHash = (value: string | undefined | null) =>
  value && /^[\w-]{32}$/.test(value) ? createHash("sha256").update(value).digest("hex") : null;

export const nobody: Actor = { userId: null, email: null, name: null, role: "customer", strong: false, guest: null };

/** For the workshop: the right role, and a second step in this session. */
export function requireAction(actor: Actor, action: Action): asserts actor is Actor & { userId: string } {
  // People without any workshop role are told nothing about it.
  if (!actor.userId || !can(actor.role, "workshop.view")) throw new AppError("not_found", "Not found.");
  if (!actor.strong) throw new AppError("unauthorized", "Confirm the second step to open the workshop.");
  if (!can(actor.role, action)) throw new AppError("forbidden", "Your role does not allow this.");
}

export function requireUser(actor: Actor): asserts actor is Actor & { userId: string; email: string } {
  if (!actor.userId) throw new AppError("unauthorized", "Sign in first.");
}

/** Letters and digits that are hard to confuse when read aloud. */
export function randomSlug(length = 12): string {
  const letters = "23456789abcdefghjkmnpqrstvwxyz";
  let out = "";
  while (out.length < length)
    for (const b of randomBytes(length * 2)) if (b < 240 && out.length < length) out += letters[b % 30];
  return out;
}
