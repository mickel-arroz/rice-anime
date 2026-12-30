import { randomUUID } from "node:crypto";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { migrate } from "drizzle-orm/libsql/migrator";
import { inject } from "vitest";
import { createDb } from "./db/db.ts";
import { openFileDb } from "./db/file-db.ts";
import { createTestApi } from "./testing.ts";

interface OldDb {
  /** Cuántas migraciones tenía aquella versión. */
  migrations: number;
  /** Sus datos, en `fixtures/`: uno o varios archivos, en su orden. */
  data: string | string[];
}

/** Un archivo con una base como la dejaba una versión anterior, con datos. */
export async function createOldDb({ migrations, data }: OldDb) {
  const folder = join(inject("dbDir"), `vieja-${randomUUID()}`);
  await cp(join(import.meta.dirname, "../migrations"), folder, { recursive: true });
  const journalFile = join(folder, "meta/_journal.json");
  const journal = JSON.parse(await readFile(journalFile, "utf8"));
  const entries = journal.entries.slice(0, migrations);
  await writeFile(journalFile, JSON.stringify({ ...journal, entries }));

  const file = join(folder, "vieja.db");
  const db = createDb(createClient({ url: pathToFileURL(file).href }));
  await migrate(db, { migrationsFolder: folder });
  for (const name of [data].flat()) {
    await db.$client.executeMultiple(
      await readFile(join(import.meta.dirname, "fixtures", name), "utf8"),
    );
  }
  return { file, db };
}

/**
 * La API de ahora con una base de aquellas, ya puesta al día. La app sigue siendo la de entonces, salvo que se diga
 * otra cosa en `options`.
 */
export async function openUpdated(
  old: OldDb,
  options: Omit<Parameters<typeof createTestApi>[0] & object, "from"> = {},
) {
  const { file, db } = await createOldDb(old);
  db.$client.close();
  (await openFileDb(file)).$client.close();
  const api = await createTestApi({ conoce: null, ...options, from: file });
  /** Un Dispositivo que ya estaba. */
  const open = async (email: string, id: string) => {
    const { token } = await api.seedSession({ email });
    const send = (method: string, path: string, body?: unknown) =>
      api.requestAs(token, path, {
        method,
        headers: { "x-dispositivo-id": id },
        body: JSON.stringify(body),
      });
    return { send, get: async (path: string) => (await send("GET", path)).json() };
  };
  return { api, open };
}
