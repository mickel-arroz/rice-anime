import {
  type AnimeAgregado,
  type AnimeNuevo,
  animeNuevoMs,
  animesNuevosPath,
} from "@rice-anime/shared";
import { and, asc, desc, eq, gte, isNull, not, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { fichasJson, isOfAnime, readFichas } from "./anime.ts";
import type { RouteDependencies } from "./auth.ts";
import { publishedMs } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import { animeNuevo, episodio, ficha, seguimiento } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/*
 * Los Animes nuevos: los que un Sitio añadió hace poco y ya tienen algún Episodio. Los escribe la Revisión
 * para todos, y cada Usuario ve los que no sigue.
 */

export function animesNuevosRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(animesNuevosPath, requireSession({ db, auth }), async (c) =>
    c.json<AnimeNuevo[]>(await findAnimesNuevos(db, c.var.user.id)),
  );

  return routes;
}

/** Desde cuándo es nuevo el Anime de una fila de `anime_nuevo`. La regla está solo aquí. */
const sinceOf = (table: typeof animeNuevo) => sql`${table.addedAt}`.mapWith(table.addedAt);

/** Todavía es nuevo, con el reloj de la API. */
const isStillNew = (table: typeof animeNuevo) =>
  sql`${sinceOf(table)} >= ${Date.now() - animeNuevoMs}`;

/** Los que ve un Usuario, del más nuevo al más antiguo. */
async function findAnimesNuevos(db: Db, userId: string): Promise<AnimeNuevo[]> {
  const since = sinceOf(animeNuevo);
  const hasEpisodio = sql`exists (select 1 from ${episodio}
    where ${isOfAnime(episodio, userId, animeNuevo)})`;
  const isFollowed = sql`exists (select 1 from ${seguimiento}
    where ${and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, userId, animeNuevo))})`;
  const rows = await db
    .select({
      ...{ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title, imageUrl: ficha.imageUrl },
      fichas: fichasJson(userId, animeNuevo),
      since,
    })
    .from(animeNuevo)
    .innerJoin(ficha, isOfFicha(ficha, animeNuevo))
    .where(and(isStillNew(animeNuevo), hasEpisodio, not(isFollowed)))
    .orderBy(desc(since), asc(ficha.slug));
  return rows.map((row) => ({
    ...row,
    fichas: readFichas(row.fichas),
    since: row.since.toISOString(),
  }));
}

/**
 * Lo que hay que escribir para sumar a los que ya había los que trajo una Revisión, y su Ficha al Catálogo si
 * no estaba. Volver a verlo no cambia desde cuándo es nuevo.
 */
export function animesAgregadosStatements(db: Db, agregados: AnimeAgregado[], now: Date) {
  // Como un solo JSON y con las columnas en el orden de su tabla, igual que los Últimos agregados.
  const rows = sql`json_each(${JSON.stringify(
    agregados.map((one) => ({
      ...one,
      addedAt: publishedMs(one.addedAt, now) ?? now.getTime(),
    })),
  )})`;
  return [
    db
      .insert(ficha)
      .select(
        sql`select value ->> 'sitio', value ->> 'slug', value ->> 'title', value ->> 'imageUrl', null,
            ${now.getTime()}, null, null, null, null, null
          from ${rows} where true`,
      )
      .onConflictDoUpdate({
        target: [ficha.sitio, ficha.slug],
        set: { imageUrl: sql`excluded.image_url` },
        setWhere: isNull(ficha.imageUrl),
      }),
    db
      .insert(animeNuevo)
      .select(
        sql`select value ->> 'sitio', value ->> 'slug', value ->> 'addedAt', ${now.getTime()}, null
          from ${rows} where true`,
      )
      .onConflictDoUpdate({
        target: [animeNuevo.sitio, animeNuevo.slug],
        set: { listedAt: sql`excluded.listed_at` },
      }),
  ] as const;
}

/**
 * De los que se subieron desde esa hora, las Fichas que hay que leer: las que no tienen ningún Episodio, y
 * las de los que se van a mostrar sin su carátula.
 */
export const findPorLeer = (db: Db, listedSince: Date) =>
  db
    .select({
      ...{ sitio: ficha.sitio, slug: ficha.slug },
      ...{ listedCount: ficha.listedCount, listedLast: ficha.listedLast },
      ...{ expectedNumber: ficha.expectedNumber, expectedAt: ficha.expectedAt },
      revisedAt: ficha.revisedAt,
    })
    .from(animeNuevo)
    .innerJoin(ficha, isOfFicha(ficha, animeNuevo))
    .where(
      and(
        gte(animeNuevo.listedAt, listedSince),
        or(
          sql`not exists (select 1 from ${episodio} where ${isOfFicha(episodio, animeNuevo)})`,
          and(isStillNew(animeNuevo), isNull(ficha.imageUrl)),
        ),
      ),
    )
    // Si se corta, que falten los menos nuevos.
    .orderBy(desc(animeNuevo.addedAt), asc(ficha.slug));
