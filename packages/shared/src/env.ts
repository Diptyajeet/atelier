import { z } from "zod";

/** Reads settings once and explains every problem at the same time. */
export function readEnv<T extends z.ZodRawShape>(
  shape: T,
  source: Record<string, string | undefined>,
): z.infer<z.ZodObject<T>> {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ""));
  const result = z.object(shape).safeParse(cleaned);
  if (result.success) return result.data as z.infer<z.ZodObject<T>>;
  const lines = result.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`);
  throw new Error(`Settings are missing or wrong:\n${lines.join("\n")}`);
}
