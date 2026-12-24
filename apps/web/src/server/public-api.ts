import { SLOTS, type Catalog } from "@atelier/domain";
import { z } from "zod";
import { AppError } from "./errors.ts";
import type { DesignView } from "./designs.ts";
import { env } from "./env.ts";

/** What the public API returns. Money is in whole paise. */
export const publicDesign = z.object({
  slug: z.string(),
  name: z.string(),
  byline: z.string(),
  url: z.url(),
  picture: z.url(),
  price: z.number().int().describe("Total in paise, GST included, when the design was last saved"),
  parts: z.object(Object.fromEntries(SLOTS.map((s) => [s, z.object({ id: z.string(), name: z.string() })]))),
  updatedAt: z.iso.datetime(),
});
export const publicPage = z.object({ designs: z.array(publicDesign), next: z.string().nullable() });
export const publicError = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export function toPublic(d: DesignView, catalog: Catalog): z.input<typeof publicDesign> {
  const site = env().SITE_URL;
  return {
    slug: d.slug,
    name: d.name,
    byline: d.byline,
    url: `${site}/d/${d.slug}`,
    picture: d.picture ? new URL(d.picture, site).toString() : `${site}/api/designs/${d.slug}/card`,
    price: d.price,
    parts: Object.fromEntries(
      SLOTS.map((slot) => [
        slot,
        {
          id: d.selection[slot],
          name: catalog.options.find((o) => o.slot === slot && o.id === d.selection[slot])?.name ?? d.selection[slot],
        },
      ]),
    ),
    updatedAt: d.updatedAt.toISOString(),
  };
}

const STATUS = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  conflict: 409,
  too_many: 429,
} as const;
export async function answer(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError)
      return Response.json({ error: { code: error.code, message: error.message } }, { status: STATUS[error.code] });
    console.error("Fault in the public API", error);
    return Response.json({ error: { code: "fault", message: "Something went wrong." } }, { status: 500 });
  }
}

export function openApi() {
  const json = (schema: z.ZodType) => ({
    "application/json": { schema: z.toJSONSchema(schema, { target: "openapi-3.0", io: "input" }) },
  });
  const text = (name: string, description: string) => ({ name, in: "query", description, schema: { type: "string" } });
  const missing = { "404": { description: "Unknown or private design", content: json(publicError) } };
  const slug = { name: "slug", in: "path", required: true, schema: { type: "string" } };
  return {
    openapi: "3.0.3",
    info: {
      title: "Atelier public designs",
      version: "1",
      description: "Read-only access to designs their owners made public.",
    },
    servers: [{ url: env().SITE_URL }],
    paths: {
      "/api/designs": {
        get: {
          summary: "List public designs, newest first",
          parameters: [
            text("metal", "Id of a case metal"),
            text("dialColour", "Id of a dial colour"),
            text("strap", "Id of a strap"),
            text("cursor", "Value of `next` from the page before"),
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 48, default: 24 } },
          ],
          responses: {
            "200": { description: "One page of designs", content: json(publicPage) },
            "400": { description: "Wrong parameter", content: json(publicError) },
          },
        },
      },
      "/api/designs/{slug}": {
        get: {
          summary: "Read one public design",
          parameters: [slug],
          responses: { "200": { description: "The design", content: json(publicDesign) }, ...missing },
        },
      },
      "/api/designs/{slug}/card": {
        get: {
          summary: "Picture of a public design, 1200 by 630",
          parameters: [slug],
          responses: { "200": { description: "The picture", content: { "image/jpeg": {} } }, ...missing },
        },
      },
    },
  };
}
