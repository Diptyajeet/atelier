import { randomBytes } from "node:crypto";
import type { Role } from "@atelier/domain";
import type { Actor } from "../src/server/actor.ts";
import { guestHash, nobody } from "../src/server/actor.ts";
import { migrateDb, openLocal, openPostgres, t, type Db } from "../src/server/db/index.ts";
import { seed } from "../src/server/db/seed.ts";
import type { ObjectStore } from "../src/server/storage.ts";

/** An empty, seeded database: in memory, or a real Postgres when TEST_DATABASE_URL is set. */
export async function testDb(): Promise<{ db: Db; close: () => Promise<void>; real: boolean }> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const { db, close } = await openLocal();
    await migrateDb(db, "local");
    await seed(db, { people: true });
    return { db, close, real: false };
  }
  // Each test file gets its own database, so files can run side by side.
  const name = `t_${randomBytes(6).toString("hex")}`;
  const admin = await openPostgres(url, 1);
  await admin.db.execute(`create database ${name}`);
  const own = new URL(url);
  own.pathname = `/${name}`;
  const { db, close } = await openPostgres(own.toString(), 20);
  await migrateDb(db, "postgres");
  await seed(db, { people: true });
  return {
    db,
    real: true,
    close: async () => {
      await close();
      await admin.db.execute(`drop database ${name} with (force)`);
      await admin.close();
    },
  };
}

export const guest = (): Actor => ({ ...nobody, guest: guestHash(randomBytes(24).toString("base64url")) });

let n = 0;
export async function person(
  db: Db,
  role: Role = "customer",
  strong = false,
): Promise<Actor & { userId: string; email: string }> {
  const email = `person${++n}@example.test`;
  const [row] = await db
    .insert(t.user)
    .values({ name: `Person ${n}`, email, role, emailVerified: true })
    .returning();
  return { ...nobody, userId: row!.id, email, name: row!.name, role, strong };
}

export function memoryStore() {
  const incoming = new Map<string, Uint8Array>();
  const files = new Map<string, Uint8Array>();
  const store: ObjectStore = {
    uploadLink: async (name) => `memory:${name}`,
    readIncoming: async (name) => incoming.get(name) ?? null,
    dropIncoming: async (name) => void incoming.delete(name),
    publish: async (name, body) => void files.set(name, body),
    drop: async (name) => void files.delete(name),
  };
  return { store, incoming, files };
}
