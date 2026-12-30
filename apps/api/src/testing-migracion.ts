import { randomUUID } from "node:crypto";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import type { Sitio } from "@rice-anime/shared";
import { migrate } from "drizzle-orm/libsql/migrator";
import { inject } from "vitest";
import { createDb } from "./db/db.ts";
import { openFileDb } from "./db/file-db.ts";
import { createTestApi } from "./testing.ts";

interface OldDb {
  /** Cuántas migraciones tenía aquella versión. */
  migrations: number;
  /** Sus datos, en `fixtures/`. */
  data: string;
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
  await db.$client.executeMultiple(
    await readFile(join(import.meta.dirname, "fixtures", data), "utf8"),
  );
  return { file, db };
}

/** La API de ahora con una base de aquellas, ya puesta al día. Con otros Sitios activos, si se dan. */
export async function openUpdated(old: OldDb, { activos }: { activos?: readonly Sitio[] } = {}) {
  const { file, db } = await createOldDb(old);
  db.$client.close();
  (await openFileDb(file)).$client.close();
  const api = await createTestApi({ from: file, ...(activos && { activos }) });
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
