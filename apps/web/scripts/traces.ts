/**
 * Shows the newest traces from the local site as trees, from click to finished job.
 *   pnpm --filter @atelier/web traces [how many] [text in the name]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { TraceLine } from "../src/server/tracing.ts";

const many = Number(process.argv[2] ?? 3);
const text = process.argv[3] ?? "job";
const file = resolve(process.env.ATELIER_DATA ?? resolve(import.meta.dirname, "../../../.data"), "traces.jsonl");
const lines = readFileSync(file, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l) as TraceLine);
const traces = Map.groupBy(lines, (l) => l.trace);
const newest = [...traces.values()].filter((t) => t.some((l) => l.name.includes(text))).slice(-many);
if (!newest.length) console.log(`No trace with "${text}" yet. Use the site a little, then try again.`);
for (const spans of newest) {
  const first = Math.min(...spans.map((s) => s.start));
  const known = new Set(spans.map((s) => s.id));
  console.log(`\n${spans[0]!.trace}  ${new Date(first).toLocaleTimeString("en-IN")}`);
  const show = (parent: string | null, depth: number) => {
    const here = spans.filter((s) => (parent ? s.parent === parent : !s.parent || !known.has(s.parent)));
    for (const s of here.sort((a, b) => a.start - b.start)) {
      const at = `${(s.start - first).toFixed(0)} ms`.padStart(9);
      console.log(`${at}  ${"  ".repeat(depth)}${s.name}  ${s.ms} ms${s.failed ? "  FAILED" : ""}`);
      show(s.id, depth + 1);
    }
  };
  show(null, 0);
}
