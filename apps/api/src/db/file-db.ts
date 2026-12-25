import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { createDb } from "./db.ts";
import { applyMigrations } from "./migrations.ts";

/** Cuánto se espera a que otro proceso termine de escribir, en vez de fallar: la API y la siembra usan la misma. */
const busyTimeoutMs = 5000;

/** Abre una base libSQL de archivo, la crea si no existe y aplica las migraciones pendientes. */
export async function openFileDb(path: string) {
  const db = createDb(createClient({ url: pathToFileURL(path).href, timeout: busyTimeoutMs }));
  await applyMigrations(db);
  return db;
}
