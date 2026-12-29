import type { FichaRef } from "@rice-anime/shared";
import { eq, type SQL, sql } from "drizzle-orm";
import type { AnyUsuario } from "./anime.ts";
import type { Db } from "./db/db.ts";
import { isOfSome } from "./db/de-ficha.ts";
import { versionDeVistos, visto } from "./db/schema.ts";

/*
 * La versión de los Vistos de un Usuario. Con ella la app sabe si algo cambió sin volver a pedirlos. Sube en la
 * misma escritura que cambia lo que se ve de ellos: marcar, calificar o quitar, sus Fichas, y el título, el tipo o
 * el estado de su Anime.
 */

const bump = (db: Db, usuarios: SQL) =>
  db
    .insert(versionDeVistos)
    .select(sql`select user_id, 1 from ${usuarios} where true`)
    .onConflictDoUpdate({
      target: versionDeVistos.userId,
      set: { version: sql`${versionDeVistos.version} + 1` },
    });

/** Cambian los de ese Usuario. */
export const bumpVistosOf = (db: Db, userId: string) =>
  bump(db, sql`(select ${userId} as user_id)`);

/** Cambia algo de esas Fichas, que es de todos: sube la de cada Usuario que las marcó. */
export const bumpVistosWith = (db: Db, fichas: FichaRef[]) =>
  bump(db, sql`(select distinct ${visto.userId} from ${visto} where ${isOfSome(visto, fichas)})`);

export const selectVersion = (db: Db, userId: AnyUsuario) =>
  db
    .select({ version: versionDeVistos.version })
    .from(versionDeVistos)
    .where(eq(versionDeVistos.userId, userId));

/** La de `selectVersion`: sin fila, todavía no cambió ninguno. */
export const readVersion = (rows: { version: number }[]) => rows[0]?.version ?? 0;
