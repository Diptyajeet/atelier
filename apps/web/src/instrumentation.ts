/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { env } = await import("./server/env.ts");
  // Reads all settings now, so a wrong one stops the start instead of the first customer.
  const { startTracing } = await import("./server/tracing.ts");
  startTracing();
  if (env().deployed) return;
  const { drainNow } = await import("./server/work.ts");
  // On a server, the edge wakes the outbox when work is due. On your own computer a timer does.
  setInterval(
    () => void drainNow().catch((error: unknown) => console.error("Follow-up work failed", error)),
    1000,
  ).unref();
}
