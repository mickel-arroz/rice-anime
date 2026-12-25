import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { dbBusyTimeoutMs } from "@rice-anime/shared";
import { createDb } from "./db.ts";
import { applyMigrations } from "./migrations.ts";

/** Abre una base libSQL de archivo, la crea si no existe y aplica las migraciones pendientes. */
export async function openFileDb(path: string) {
  const db = createDb(createClient({ url: pathToFileURL(path).href, timeout: dbBusyTimeoutMs }));
  await applyMigrations(db);
  return db;
}
