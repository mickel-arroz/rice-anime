import {
  type AnimeAtrasado,
  atrasoMs,
  type FichasDeAnime,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import { and, eq, isNotNull, lt, lte, not, or, type SQLWrapper, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
  type AnyFicha,
  type AnyUsuario,
  isDecidedIn,
  isOfAnime,
  isPrincipalOf,
  isSeguimientoOf,
} from "./anime.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import { emparejamiento, episodio, ficha, seguimiento } from "./db/schema.ts";
import { isToSearch } from "./emparejamiento.ts";

/*
 * Un Anime va atrasado si su Ficha del Sitio principal debería tener ya un Episodio, y no lo tiene. Entonces
 * se busca también en el de respaldo. La regla está solo aquí.
 */

/** El que se esperaba, para el Usuario que lo sigue. Se lee junto con su Seguimiento y su Ficha principal. */
const esperado = (limit: Date | SQLWrapper) => {
  const { expectedNumber } = ficha;
  const publicado = alias(episodio, "publicado");
  return sql<number | null>`iif(${and(
    lte(ficha.expectedAt, limit),
    lte(seguimiento.startEpisodio, expectedNumber),
    sql`not exists (select 1 from ${episodio} as ${publicado}
      where ${and(isOfFicha(publicado, ficha), eq(publicado.number, expectedNumber))})`,
  )}, ${expectedNumber}, null)`;
};

/**
 * El primero que falta en medio de su lista, si el siguiente salió hace ese tiempo. El que ya está en otra
 * Ficha del Anime no falta. Solo se mira en los que siguen sacando Episodios.
 */
const saltado = (limit: Date | SQLWrapper) => {
  const siguiente = alias(episodio, "siguiente");
  const anterior = alias(episodio, "anterior");
  const mismo = alias(episodio, "mismo");
  const number = sql`${siguiente.number} - 1`;
  return sql<number | null>`(select min(${number}) from ${episodio} as ${siguiente} where ${and(
    isNotNull(ficha.expectedAt),
    isOfFicha(siguiente, ficha),
    eq(siguiente.special, false),
    lte(seguimiento.startEpisodio, number),
    lte(siguiente.detectedAt, limit),
    sql`exists (select 1 from ${episodio} as ${anterior}
      where ${and(isOfFicha(anterior, ficha), lt(anterior.number, number))})`,
    sql`not exists (select 1 from ${episodio} as ${mismo}
      where ${and(isOfAnime(mismo, seguimiento.userId, ficha), eq(mismo.number, number))})`,
  )})`;
};

/** Lo que se esperaba para entonces ya debería estar. */
export const limitNow = () => new Date(Date.now() - atrasoMs);

/** Los que alguien sigue y van atrasados, sin decir quién, y en cuáles toca buscar la Ficha de respaldo. */
export async function findAtrasados(db: Db): Promise<Omit<AnimeAtrasado, "respaldos">[]> {
  const limit = limitNow();
  const respaldo = alias(ficha, "respaldo");
  const needsSearch = and(
    not(isDecidedIn(sitioRespaldo.id, seguimiento.userId, ficha)),
    isToSearch(),
    sql`not exists (select 1 from ${ficha} as ${respaldo} where ${and(
      isOfAnime(respaldo, seguimiento.userId, ficha),
      eq(respaldo.sitio, sitioRespaldo.id),
    )})`,
  );
  const rows = await db
    .select({
      ...{ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title },
      needsSearch: sql<number>`max(${needsSearch})`,
    })
    .from(seguimiento)
    .innerJoin(ficha, isPrincipalOf(ficha, seguimiento.userId, seguimiento))
    .leftJoin(
      emparejamiento,
      and(isOfFicha(emparejamiento, ficha), eq(emparejamiento.otroSitio, sitioRespaldo.id)),
    )
    .where(
      and(
        // El `+` es para que empiece por los Seguimientos: con el índice recorrería todo el Catálogo por cada uno.
        sql`+${ficha.sitio} = ${sitioPrincipal.id}`,
        or(isNotNull(esperado(limit)), isNotNull(saltado(limit))),
      ),
    )
    .groupBy(ficha.sitio, ficha.slug)
    .orderBy(ficha.slug);
  return rows.map((row) => ({ ...row, needsSearch: Boolean(row.needsSearch) }));
}

/** Qué Episodio le falta al Sitio principal del Anime de esa Ficha, si el Usuario lo sigue: un JSON para `readAtraso`. */
export const atrasoJson = (db: Db, userId: AnyUsuario, ref: AnyFicha, limit: SQLWrapper) =>
  sql<string | null>`(${db
    .select({
      json: sql`json_object('esperado', ${esperado(limit)}, 'saltado', ${saltado(limit)},
        'expectedAt', ${ficha.expectedAt})`,
    })
    .from(seguimiento)
    .innerJoin(ficha, isPrincipalOf(ficha, seguimiento.userId, seguimiento))
    .where(
      and(
        eq(seguimiento.userId, userId),
        isSeguimientoOf(userId, ref),
        eq(ficha.sitio, sitioPrincipal.id),
      ),
    )})`;

export function readAtraso(json: string | null): FichasDeAnime["atraso"] {
  if (json === null) return undefined;
  const { esperado, saltado, expectedAt } = JSON.parse(json) as Record<
    "esperado" | "saltado" | "expectedAt",
    number | null
  >;
  if (esperado !== null)
    return {
      number: esperado,
      expectedAt: expectedAt === null ? null : new Date(expectedAt).toISOString(),
    };
  return saltado === null ? undefined : { number: saltado, expectedAt: null };
}
