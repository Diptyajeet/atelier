"use client";

import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import type { Router } from "@/server/api/router";

export const api: RouterClient<Router> = createORPCClient(
  new RPCLink({
    url: () => `${window.location.origin}/rpc`,
    fetch: (request, init) => fetch(request, { ...init, credentials: "same-origin" }),
  }),
);

/** What to tell the visitor when a call failed. */
export function explain(error: unknown): string {
  if (error instanceof ORPCError) return error.message;
  if (typeof navigator !== "undefined" && !navigator.onLine)
    return "You are offline. Your work stays in this browser. Try again when you are back.";
  return "The workshop did not answer. Your work stays in this browser. Try again in a moment.";
}
