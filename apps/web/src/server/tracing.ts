import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchSpanProcessor,
  NodeTracerProvider,
  type ReadableSpan,
  type SpanExporter,
} from "@opentelemetry/sdk-trace-node";
import { env } from "./env.ts";
import { dataDir } from "./db/index.ts";

/** One line for each step, read by `pnpm --filter @atelier/web traces`. */
export interface TraceLine {
  trace: string;
  id: string;
  parent: string | null;
  name: string;
  start: number;
  ms: number;
  failed: boolean;
}

/** Addresses can hold the key of an order or a sign-in link, so everything after "?" is left out. */
function clean(span: ReadableSpan): ReadableSpan {
  for (const [key, value] of Object.entries(span.attributes))
    if (typeof value === "string" && value.includes("?")) span.attributes[key] = value.split("?")[0];
  (span as { name: string }).name = span.name.split("?")[0]!;
  return span;
}

class FileExporter implements SpanExporter {
  private readonly file: string;
  constructor() {
    mkdirSync(dataDir(), { recursive: true });
    this.file = dataDir("traces.jsonl");
    writeFileSync(this.file, "");
  }
  export(spans: ReadableSpan[], done: (result: { code: number }) => void) {
    const lines = spans.map(clean).map((s): TraceLine => ({
      trace: s.spanContext().traceId,
      id: s.spanContext().spanId,
      parent: s.parentSpanContext?.spanId ?? null,
      name: s.name,
      start: s.startTime[0] * 1000 + s.startTime[1] / 1e6,
      ms: +(s.duration[0] * 1000 + s.duration[1] / 1e6).toFixed(1),
      failed: s.status.code === 2,
    }));
    appendFileSync(this.file, lines.map((l) => JSON.stringify(l) + "\n").join(""));
    done({ code: 0 });
  }
  shutdown = () => Promise.resolve();
}

/**
 * Records what each request and job did. On a server the steps go to the
 * address in OTEL_EXPORTER_OTLP_ENDPOINT, or nowhere. On your own computer they
 * go to a file.
 */
export function startTracing() {
  let exporter: SpanExporter;
  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    const remote = new OTLPTraceExporter();
    exporter = {
      export: (spans, done) => remote.export(spans.map(clean), done),
      shutdown: () => remote.shutdown(),
    };
  } else if (!env().deployed) exporter = new FileExporter();
  else return;
  new NodeTracerProvider({
    resource: resourceFromAttributes({ "service.name": "atelier-web" }),
    spanProcessors: [new BatchSpanProcessor(exporter, { scheduledDelayMillis: 1000 })],
  }).register();
}
