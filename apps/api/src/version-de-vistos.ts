import { type FichaRef, sitiosSinCabecera } from "@rice-anime/shared";
import { eq, type SQL, sql } from "drizzle-orm";
import type { AnyUsuario } from "./anime.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha, isOfSome } from "./db/de-ficha.ts";
import { ficha, versionDeVistos, visto } from "./db/schema.ts";
import type { Vista } from "./vista.ts";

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

/** Cambia algo de esas Fichas, que es de todos: sube la de cada Usuario que las marcó, si se cumple `when`. */
export const bumpVistosWith = (db: Db, fichas: FichaRef[], when: SQL = sql`true`) =>
  bump(
    db,
    sql`(select distinct ${visto.userId} from ${visto} where ${isOfSome(visto, fichas)} and ${when})`,
  );

/**
 * Se va a guardar lo que dice el inicio de un Sitio: sube la de cada Usuario que marcó una Ficha a la que le cambia
 * el Tipo, o a la que le faltaba la portada. Va antes de guardarlo. `fichas` es un `json_each` con todas.
 */
export const bumpVistosConInicio = (db: Db, fichas: SQL) =>
  bump(
    db,
    sql`(select distinct ${visto.userId} from ${fichas} as inicio
      join ${ficha} on ${ficha.sitio} = inicio.value ->> 'sitio' and ${ficha.slug} = inicio.value ->> 'slug'
      join ${visto} on ${isOfFicha(visto, ficha)}
      where ${ficha.tipo} is not coalesce(inicio.value ->> 'tipo', ${ficha.tipo})
        or (${ficha.imageUrl} is null and inicio.value ->> 'imageUrl' is not null))`,
  );

export const selectVersion = (db: Db, userId: AnyUsuario) =>
  db
    .select({ version: versionDeVistos.version })
    .from(versionDeVistos)
    .where(eq(versionDeVistos.userId, userId));

/**
 * La de `selectVersion`, para una app. Lo que ve de ellos también depende de qué Sitios se usan y de cuáles conoce, así
 * que cada combinación tiene sus versiones: si cambia, ninguna que ya tuviera vale. Con los mismos Sitios sube de uno en
 * uno; al cambiarlos puede bajar. A las apps de ahora les da igual: comparan si es otra. La 1.2.0 mira si es mayor, y si
 * bajó sigue con la lista de Vistos que tenga abierta hasta que se vuelve a abrir.
 */
export const versionFor = (vista: Vista, rows: { version: number }[]) =>
  marcaOf(vista) * maxCambios + (rows[0]?.version ?? 0);

/** Cuántos cambios de un Usuario caben en cada combinación. Con ella, la versión sigue siendo un entero exacto. */
const maxCambios = 2 ** 20;

/** Un número de 32 bits por combinación. La de siempre es 0: no cambia la versión que ya tienen las apps. */
function marcaOf({ usados, apagados }: Vista) {
  const text = `${usados.map(({ id }) => id).join()}|${apagados.join()}`;
  if (text === `${sitiosSinCabecera.join()}|`) return 0;
  // FNV-1a.
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return hash;
}
