import type { DesignRoom } from "./room.ts";

export interface Env {
  DesignRoom: DurableObjectNamespace<DesignRoom>;
  JOBS: Queue<Job>;
  PRODUCTION: Workflow<ProductionInput>;
  SITE_URL: string;
  /** Where browsers come from, when that is not the address the edge itself uses for the site. */
  ROOM_ORIGIN?: string;
  STAGE_SECONDS: string;
  /** Shared with the web app. Signs everything that goes between the two. */
  EDGE_SECRET?: string;
  LOCAL?: string;
}

export interface Job {
  id: string;
  topic: string;
  body: Record<string, string>;
  trace: string | null;
  /** Seconds the queue holds it back. */
  delay?: number;
}
export interface ProductionInput {
  order: string;
  trace: string | null;
}

/** The same known value as in the web app, and only for a copy on your own computer. */
export function secretOf(env: Env): string {
  if (env.EDGE_SECRET) return env.EDGE_SECRET;
  if (env.LOCAL === "1") return "local-only-edge-do-not-use-on-a-server";
  throw new Error("EDGE_SECRET is missing. Set it with: wrangler secret put EDGE_SECRET");
}
