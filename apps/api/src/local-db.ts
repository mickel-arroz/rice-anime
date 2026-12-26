import { resolve } from "node:path";
import { openFileDb } from "./db/file-db.ts";

const path = resolve(process.env.LOCAL_DB_PATH ?? `${import.meta.dirname}/../local.db`);

/** Base de desarrollo, con las migraciones al día. */
export async function openLocalDb() {
  const db = await openFileDb(path);
  console.log(`Base local lista en ${path}`);
  return db;
}
