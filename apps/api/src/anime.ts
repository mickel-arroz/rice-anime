import { type FichaRef, type SitioId, sitios } from "@rice-anime/shared";
import { and, isNotNull, or, type SQLWrapper, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { type FichaColumns, isOfAnyFicha, isOfFicha } from "./catalogo.ts";
import { emparejamiento, episodio, ficha, seguimiento } from "./db/schema.ts";

/*
 * Un Anime es una Ficha y las que tiene emparejadas (ADR 0009). Todo lo que se pregunta de un Anime, y
 * no de una sola Ficha, pasa por aquí: es el único sitio que sabe cómo se guardan los emparejamientos.
 */

type AnyFicha = FichaRef | FichaColumns;

/** Las otras Fichas del Anime de una Ficha: su Sitio y su slug. */
const otrasFichas = (ref: AnyFicha) =>
  sql`select ${emparejamiento.otroSitio}, ${emparejamiento.otroSlug} from ${emparejamiento}
    where ${and(isOfFicha(emparejamiento, ref), isNotNull(emparejamiento.otroSlug))}`;

/** Todas las del Anime de una Ficha, también ella. */
const fichasOf = (ref: AnyFicha) =>
  sql`(select ${ref.sitio} as sitio, ${ref.slug} as slug union all ${otrasFichas(ref)})`;

/** ¿La fila es de alguna Ficha del Anime de esa Ficha? */
export const isOfAnime = (table: FichaColumns, ref: AnyFicha) =>
  // Con el `union` directamente en el `in`, SQLite no usa la clave de la tabla y la recorre entera.
  isOfAnyFicha(table, sql`(select sitio, slug from ${fichasOf(ref)})`);

/** ¿La fila es de alguna Ficha de esos Animes? `refs` es una consulta como la de `isOfAnyFicha`. */
export const isOfAnyAnime = (table: FichaColumns, refs: SQLWrapper) =>
  or(
    isOfAnyFicha(table, refs),
    isOfAnyFicha(
      table,
      sql`(select ${emparejamiento.otroSitio}, ${emparejamiento.otroSlug} from ${emparejamiento}
        where ${and(isOfAnyFicha(emparejamiento, refs), isNotNull(emparejamiento.otroSlug))})`,
    ),
  );

/** El lugar de un Sitio en el orden en que se usan. */
export const sitioOrder = (sitio: SQLWrapper) =>
  sql`case ${sitio} ${sql.join(
    sitios.map(({ id }, index) => sql`when ${id} then ${index}`),
    sql` `,
  )} end`;

const otraFicha = alias(ficha, "otra_ficha");
/** La fila de la Ficha con la que se muestra un Anime: la del primer Sitio que lo tiene. */
export const isPrincipalOf = (table: SQLWrapper, ref: AnyFicha) =>
  sql`${table}.rowid = (
    select ${otraFicha}.rowid from ${ficha} as ${otraFicha} where ${isOfAnime(otraFicha, ref)}
    order by ${sitioOrder(otraFicha.sitio)} limit 1
  )`;

const otroSeguimiento = alias(seguimiento, "otro_seguimiento");
/**
 * La fila del Seguimiento de un Anime. Si el Usuario seguía dos de sus Fichas antes de que se
 * emparejaran, es el más antiguo.
 */
export const isSeguimientoOf = (userId: string | SQLWrapper, ref: AnyFicha) =>
  sql`${seguimiento}.rowid = (
    select ${otroSeguimiento}.rowid from ${seguimiento} as ${otroSeguimiento}
    where ${otroSeguimiento.userId} = ${userId} and ${isOfAnime(otroSeguimiento, ref)}
    order by ${otroSeguimiento.createdAt}, ${sitioOrder(otroSeguimiento.sitio)} limit 1
  )`;

const otroEpisodio = alias(episodio, "otro_episodio");
/**
 * Cuándo se detectó un Episodio de un Anime: la fecha más antigua entre sus Fichas. Los números que no
 * superan el último que ya se conocía por otra Ficha cuentan como detectados, aunque ella no los tenga.
 */
export const detectedAtOf = ({ sitio, slug, number, detectedAt }: typeof episodio) =>
  sql<number>`min(${detectedAt}, coalesce((
    select ${otroEpisodio.detectedAt} from ${episodio} as ${otroEpisodio}
    where ${isOfAnyFicha(otroEpisodio, sql`(${otrasFichas({ sitio, slug })})`)}
      and ${otroEpisodio.number} >= ${number}
    order by ${otroEpisodio.number} limit 1
  ), ${detectedAt}))`;

/** Las Fichas del Anime de una Ficha, como un JSON que lee `readFichas`. */
export const fichasJson = (ref: AnyFicha) =>
  sql<string>`(select json_group_array(json_object('sitio', de.sitio, 'slug', de.slug))
    from ${fichasOf(ref)} as de)`;

const orderOf = (sitio: SitioId) => sitios.findIndex(({ id }) => id === sitio);
/** En el orden de los Sitios. */
export const readFichas = (json: string) =>
  (JSON.parse(json) as FichaRef[]).sort((a, b) => orderOf(a.sitio) - orderOf(b.sitio));
