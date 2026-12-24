import { GUEST_COOKIE, guestHash, newGuest, type Actor } from "./actor.ts";
import { actorFor } from "./auth.ts";
import { getDb } from "./db/index.ts";
import { env } from "./env.ts";

/** True when a request that changes something was sent by a page of this site. */
export function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(env().SITE_URL).origin;
}

export async function openContext(headers: Headers) {
  const db = await getDb();
  const actor = await actorFor(db, headers);
  let cookie: string | null = null;
  return {
    context: {
      db,
      actor,
      headers,
      keepGuest(): Actor {
        if (actor.userId || actor.guest) return actor;
        const value = newGuest();
        const secure = env().SITE_URL.startsWith("https:") ? "; Secure" : "";
        cookie = `${GUEST_COOKIE}=${value}; Path=/; Max-Age=${180 * 24 * 3600}; HttpOnly; SameSite=Lax${secure}`;
        return Object.assign(actor, { guest: guestHash(value) });
      },
    },
    /** Adds the guest cookie when one was needed. */
    finish(response: Response) {
      if (cookie) response.headers.append("set-cookie", cookie);
      response.headers.set("cache-control", "private, no-store");
      return response;
    },
  };
}
