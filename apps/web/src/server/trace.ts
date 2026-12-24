import { context, propagation, trace } from "@opentelemetry/api";

/** The current trace in the W3C format, so a job can be connected to the click that caused it. */
export function currentTrace(): string | null {
  const span = trace.getActiveSpan()?.spanContext();
  return span ? `00-${span.traceId}-${span.spanId}-0${span.traceFlags & 1}` : null;
}

/** Runs work as a part of an earlier trace. Without tracing it just runs the work. */
export async function inTrace<T>(name: string, parent: string | null, work: () => Promise<T>): Promise<T> {
  const from = parent ? propagation.extract(context.active(), { traceparent: parent }) : context.active();
  return trace.getTracer("atelier").startActiveSpan(name, {}, from, async (span) => {
    try {
      return await work();
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({ code: 2 });
      throw error;
    } finally {
      span.end();
    }
  });
}
