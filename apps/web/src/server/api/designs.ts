import { z } from "zod";
import * as service from "../designs.ts";
import { env } from "../env.ts";
import { finishUpload, startUpload, uploadInput } from "../previews.ts";
import { storage, takesPictures } from "../storage.ts";
import { base } from "./base.ts";

const slug = z.string().min(3).max(40);

export const designs = {
  save: base
    .input(z.object({ slug: slug.optional(), name: service.nameInput, selection: service.selectionInput }))
    .handler(({ context, input }) =>
      service.saveDesign(context.db, context.keepGuest(), { ...input, selection: input.selection as never }),
    ),
  mine: base.handler(({ context }) => service.myDesigns(context.db, context.actor, env().ASSET_URL)),
  change: base
    .input(
      z.object({
        slug,
        name: service.nameInput.optional(),
        visibility: service.visibilityInput.optional(),
        byline: z.string().trim().max(40).optional(),
      }),
    )
    .handler(({ context, input }) => service.changeDesign(context.db, context.actor, input)),
  remove: base.input(z.object({ slug })).handler(async ({ context, input }) => {
    const files = await service.removeDesign(context.db, context.actor, input.slug);
    const store = await storage();
    await Promise.all(files.map((f) => store.drop(f)));
  }),
  /** Null when this copy has no place for pictures. Links then show a drawing of the watch. */
  startPicture: base
    .input(uploadInput)
    .handler(async ({ context, input }) =>
      takesPictures() ? startUpload(context.db, await storage(), context.actor, input) : null,
    ),
  finishPicture: base
    .input(z.object({ id: z.uuid() }))
    .handler(async ({ context, input }) => finishUpload(context.db, await storage(), context.actor, input.id)),
};
