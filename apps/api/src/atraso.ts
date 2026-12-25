import {
  type AnimeAtrasado,
  atrasoMs,
  type FichaRef,
  type FichasDeAnime,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import { and, eq, isNotNull, isNull, lt, lte, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { isDecidedIn, isOfAnime, isPrincipalOf, isSeguimientoOf } from "./anime.ts";
import { isOfFicha } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { emparejamiento, episodio, ficha, seguimiento } from "./db/schema.ts";
import { isSearchOutdated } from "./emparejamiento.ts";

/*
 * Un Anime va atrasado si su Ficha del Sitio principal debería tener ya un Episodio, y no lo tiene. Entonces
 * se busca también en el de respaldo. La regla está solo aquí.
 */

/** El que se esperaba, para el Usuario que lo sigue. Se lee junto con su Seguimiento y su Ficha principal. */
const esperado = (limit: Date) => {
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
const saltado = (limit: Date) => {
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

const limitNow = () => new Date(Date.now() - atrasoMs);

/** Los que alguien sigue y van atrasados, sin decir quién, y en cuáles toca buscar la Ficha de respaldo. */
export async function findAtrasados(db: Db): Promise<Omit<AnimeAtrasado, "respaldos">[]> {
  const limit = limitNow();
  const respaldo = alias(ficha, "respaldo");
  const needsSearch = and(
    not(isDecidedIn(sitioRespaldo.id, seguimiento.userId, ficha)),
    or(isNull(emparejamiento.result), isSearchOutdated),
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
        eq(ficha.sitio, sitioPrincipal.id),
        or(isNotNull(esperado(limit)), isNotNull(saltado(limit))),
      ),
    )
    .groupBy(ficha.sitio, ficha.slug)
    .orderBy(ficha.slug);
  return rows.map((row) => ({ ...row, needsSearch: Boolean(row.needsSearch) }));
}

/** Qué Episodio le falta al Sitio principal del Anime de esa Ficha, si el Usuario lo sigue. */
export async function findAtraso(
  db: Db,
  userId: string,
  ref: FichaRef,
): Promise<FichasDeAnime["atraso"]> {
  const limit = limitNow();
  const [found] = await db
    .select({
      esperado: esperado(limit),
      saltado: saltado(limit),
      expectedAt: ficha.expectedAt,
    })
    .from(seguimiento)
    .innerJoin(ficha, isPrincipalOf(ficha, seguimiento.userId, seguimiento))
    .where(
      and(
        eq(seguimiento.userId, userId),
        isSeguimientoOf(userId, ref),
        eq(ficha.sitio, sitioPrincipal.id),
      ),
    );
  if (!found) return undefined;
  const { esperado: number, saltado: skipped, expectedAt } = found;
  if (number !== null) return { number, expectedAt: expectedAt?.toISOString() ?? null };
  return skipped === null ? undefined : { number: skipped, expectedAt: null };
}
