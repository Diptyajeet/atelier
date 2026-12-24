import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { actorFor } from "./auth.ts";
import { currentCatalog } from "./catalog.ts";
import { getDb } from "./db/index.ts";

/** Read once for each page view, however many components ask. */
export const getActor = cache(async () => actorFor(await getDb(), await headers()));
export const getCatalog = cache(async () => currentCatalog(await getDb()));
