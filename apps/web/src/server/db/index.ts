import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { env } from "../env.ts";
import * as schema from "./schema.ts";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export * as t from "./schema.ts";

/** Local data lives in .data, or where ATELIER_DATA points, so tests never touch your own designs. */
export const dataDir = (...parts: string[]) => resolve(process.env.ATELIER_DATA ?? resolve(root(), ".data"), ...parts);

/** The repository root, found from wherever the app was started. */
export function root(): string {
  let at = process.cwd();
  while (!existsSync(resolve(at, "pnpm-workspace.yaml")) && dirname(at) !== at) at = dirname(at);
  return at;
}
const migrationsFolder = () => resolve(root(), "apps/web/drizzle");

/** Postgres on a server. */
export async function openPostgres(url: string, max = 5): Promise<{ db: Db; close: () => Promise<void> }> {
  const [{ Pool }, { drizzle }] = await Promise.all([import("pg"), import("drizzle-orm/node-postgres")]);
  const pool = new Pool({ connectionString: url, max });
  // A cut connection is replaced at the next query. Without a listener, Node would end the whole process.
  pool.on("error", (error) => console.warn(`A quiet database connection was cut: ${error.message}`));
  return { db: drizzle(pool, { schema }) as unknown as Db, close: () => pool.end() };
}

/** Postgres inside this process. Only one process may open a folder at a time. */
export async function openLocal(folder?: string): Promise<{ db: Db; close: () => Promise<void> }> {
  const [{ PGlite }, { drizzle }] = await Promise.all([import("@electric-sql/pglite"), import("drizzle-orm/pglite")]);
  if (folder) await mkdir(dirname(folder), { recursive: true });
  const client = await PGlite.create(folder ? { dataDir: folder } : {});
  return { db: drizzle(client, { schema }) as unknown as Db, close: () => client.close() };
}

export async function migrateDb(db: Db, kind: "postgres" | "local") {
  if (kind === "postgres") {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db as never, { migrationsFolder: migrationsFolder() });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db as never, { migrationsFolder: migrationsFolder() });
  }
}

const holder = globalThis as unknown as { atelierDb?: Promise<Db> };

/** One database for the whole process, also while modules reload in development. */
export function getDb(): Promise<Db> {
  return (holder.atelierDb ??= (async () => {
    const url = env().DATABASE_URL;
    if (url) return (await openPostgres(url)).db;
    const { db } = await openLocal(dataDir("db"));
    await migrateDb(db, "local");
    const { seed } = await import("./seed.ts");
    await seed(db, { people: true });
    return db;
  })().catch((error: unknown) => {
    holder.atelierDb = undefined;
    throw error;
  }));
}
