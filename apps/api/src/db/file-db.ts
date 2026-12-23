import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createDb } from "./db.ts";

const migrationsFolder = `${import.meta.dirname}/../../migrations`;

/** Abre una base libSQL de archivo, la crea si no existe y aplica las migraciones pendientes. */
export async function openFileDb(path: string) {
  const db = createDb(createClient({ url: pathToFileURL(path).href }));
  await migrate(db, { migrationsFolder });
  return db;
}
