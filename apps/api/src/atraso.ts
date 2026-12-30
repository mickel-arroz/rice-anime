import { type AnimeAtrasado, atrasoMs, type FichasDeAnime, type SitioId } from "@rice-anime/shared";
import { and, eq, inArray, isNotNull, lt, lte, not, or, type SQLWrapper, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
  type AnyFicha,
  type AnyUsuario,
  isDecidedIn,
  isOfAnime,
  isPrincipalOf,
  isSeguimientoOf,
  isVisibleOfAnime,
  siguientesA,
} from "./anime.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import { emparejamiento, episodio, ficha, seguimiento } from "./db/schema.ts";
import { isSearchOutdated } from "./emparejamiento.ts";
import type { Activos, Vista } from "./vista.ts";

/*
 * Un Anime va atrasado si la Ficha con la que se muestra debería tener ya un Episodio, y no lo tiene. Entonces se
 * busca también en los Sitios siguientes. La regla está solo aquí.
 */

/** Los Sitios en los que un Anime puede ir atrasado: el primero, y cualquiera que tenga otro detrás. */
const sitiosConAtraso = (activos: Activos) =>
  activos.filter((_, index) => index === 0 || index < activos.length - 1).map(({ id }) => id);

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
const saltado = (vista: Vista, limit: Date | SQLWrapper) => {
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
    // Casi siempre está en la suya: solo si no, se buscan las demás.
    sql`not exists (select 1 from ${episodio} as ${mismo}
      where ${and(isOfFicha(mismo, ficha), eq(mismo.number, number))})`,
    sql`not exists (select 1 from ${episodio} as ${mismo}
      where ${and(isVisibleOfAnime(vista, mismo, seguimiento.userId, ficha), eq(mismo.number, number))})`,
  )})`;
};

/** Lo que se esperaba para entonces ya debería estar. */
export const limitNow = () => new Date(Date.now() - atrasoMs);

/** Los que alguien sigue y van atrasados, sin decir quién, y en qué Sitios siguientes toca buscarlos. */
export async function findAtrasados(
  db: Db,
  vista: Vista,
): Promise<Omit<AnimeAtrasado, "respaldos">[]> {
  const limit = limitNow();
  const { usados } = vista;
  const otra = alias(ficha, "otra");
  /** A alguno de los que lo siguen le falta su Ficha de ese Sitio, y nadie la ha buscado o ya toca otra vez. */
  const isToSearchIn = (sitio: SitioId) =>
    sql<number>`max(${and(
      not(isDecidedIn(sitio, seguimiento.userId, ficha)),
      sql`not exists (select 1 from ${emparejamiento} where ${and(
        isOfFicha(emparejamiento, ficha),
        eq(emparejamiento.otroSitio, sitio),
        not(isSearchOutdated()),
      )})`,
      sql`not exists (select 1 from ${ficha} as ${otra} where ${and(
        isOfAnime(otra, seguimiento.userId, ficha),
        eq(otra.sitio, sitio),
      )})`,
    )})`;
  const rows = await db
    .select({
      ...{ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title },
      toSearch: sql<string>`json_object(${sql.join(
        usados.slice(1).flatMap(({ id }) => [sql`${id}`, isToSearchIn(id)]),
        sql`, `,
      )})`,
      // Pueden seguirlo varios, desde Episodios distintos.
      esperado: sql<number | null>`max(${esperado(limit)})`,
      saltado: sql<number | null>`min(${saltado(vista, limit)})`,
    })
    .from(seguimiento)
    .innerJoin(ficha, isPrincipalOf(vista, ficha, seguimiento.userId, seguimiento))
    .where(
      and(
        // El `+` es para que empiece por los Seguimientos: con el índice recorrería todo el Catálogo por cada uno.
        inArray(sql`+${ficha.sitio}`, sitiosConAtraso(vista.usados)),
        or(isNotNull(esperado(limit)), isNotNull(saltado(vista, limit))),
      ),
    )
    .groupBy(ficha.sitio, ficha.slug)
    .orderBy(ficha.slug);
  return rows.map(({ toSearch, esperado, saltado, ...anime }) => {
    const isToSearch = JSON.parse(toSearch) as Partial<Record<SitioId, number>>;
    const siguientes = siguientesA(usados, anime.sitio);
    const porBuscar = siguientes.filter((sitio) => isToSearch[sitio] === 1);
    return {
      ...{ ...anime, needsSearch: porBuscar.length > 0 },
      ...(siguientes.length > 1 && { porBuscar, faltan: { esperado, saltado } }),
    };
  });
}

/** Qué Episodio le falta al Anime de esa Ficha en el primer Sitio que lo tiene, si el Usuario lo sigue: un JSON para `readAtraso`. */
export const atrasoJson = (
  db: Db,
  vista: Vista,
  userId: AnyUsuario,
  ref: AnyFicha,
  limit: SQLWrapper,
) =>
  sql<string | null>`(${db
    .select({
      json: sql`json_object('esperado', ${esperado(limit)}, 'saltado', ${saltado(vista, limit)},
        'expectedAt', ${ficha.expectedAt})`,
    })
    .from(seguimiento)
    .innerJoin(ficha, isPrincipalOf(vista, ficha, seguimiento.userId, seguimiento))
    .where(
      and(
        eq(seguimiento.userId, userId),
        isSeguimientoOf(vista.activos, userId, ref),
        inArray(ficha.sitio, sitiosConAtraso(vista.usados)),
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
