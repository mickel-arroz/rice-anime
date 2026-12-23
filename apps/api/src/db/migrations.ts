import { migrate } from "drizzle-orm/libsql/migrator";
import type { Db } from "./db.ts";

const migrationsFolder = `${import.meta.dirname}/../../migrations`;

/** Aplica las migraciones pendientes. Lee los archivos del repo, así que no sirve en el Worker. */
export const applyMigrations = (db: Db) => migrate(db, { migrationsFolder });
