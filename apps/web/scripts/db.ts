/**
 * Creates or updates the tables of a deployed database and fills in the catalogue. Safe to run again.
 *   DATABASE_URL=postgres://... pnpm --filter @atelier/web db:deploy
 * On your own computer the site does this by itself.
 */
import { migrateDb, openPostgres } from "../src/server/db/index.ts";
import { seed } from "../src/server/db/seed.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL to the database you want to prepare.");
const { db, close } = await openPostgres(url, 1);
try {
  await migrateDb(db, "postgres");
  // Without demo staff: anyone could read their addresses here and ask for a sign-in link.
  await seed(db, { people: false });
  console.log(`Ready: ${new URL(url).hostname}`);
} finally {
  await close();
}
