import { sql, type SQL } from "drizzle-orm";
import { expect, it } from "vitest";
import { openPostgres, type Db } from "../src/server/db/index.ts";

const url = process.env.TEST_DATABASE_URL;

// Hosted databases cut quiet connections all the time. Node ends the whole site if nobody listens for that.
it.skipIf(!url)("goes on after the database cuts a quiet connection", async () => {
  const site = await openPostgres(url!, 1);
  const admin = await openPostgres(url!, 1);
  const ask = async (db: Db, query: SQL) =>
    ((await db.execute(query)) as unknown as { rows: { n: number }[] }).rows[0]!.n;
  const me = sql`select pg_backend_pid() as n`;
  const before = await ask(site.db, me);
  await admin.db.execute(sql`select pg_terminate_backend(${before})`);
  // The site asks nothing until the connection is gone, so the news arrives while it is quiet.
  await expect
    .poll(() => ask(admin.db, sql`select count(*)::int as n from pg_stat_activity where pid = ${before}`))
    .toBe(0);
  expect(await ask(site.db, me)).not.toBe(before);
  await site.close();
  await admin.close();
});
