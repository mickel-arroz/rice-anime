import {
  type AnimeAgregado,
  type AnimeNuevo,
  animeNuevoMs,
  animesNuevosPath,
  type FichaRef,
} from "@rice-anime/shared";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNull,
  not,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { fichasJson, isOfAnime, readFichas } from "./anime.ts";
import type { RouteDependencies } from "./auth.ts";
import { publishedMs } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfFicha } from "./db/de-ficha.ts";
import { animeNuevo, episodio, ficha, seguimiento } from "./db/schema.ts";
import { descarteOf } from "./descartes.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/*
 * Los Animes nuevos: los que un Sitio añadió hace poco y ya tienen algún Episodio. Los escribe la Revisión
 * para todos, y cada Usuario ve los que no sigue ni descartó.
 */

export function animesNuevosRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(animesNuevosPath, requireSession({ db, auth }), async (c) =>
    c.json<AnimeNuevo[]>(await findAnimesNuevos(db, c.var.user.id)),
  );

  return routes;
}

/** No se conoce ningún Episodio de esa Ficha. */
const hasNoEpisodios = (ref: FichaRef | FichaColumns) =>
  sql`not exists (select 1 from ${episodio} where ${isOfFicha(episodio, ref)})`;

const suyo = alias(episodio, "suyo");
/** Un dato de todos los Episodios que se conocen de la Ficha de una fila. */
const ofEpisodios = (table: FichaColumns, value: SQL) =>
  sql`(select ${value} from ${episodio} as ${suyo} where ${isOfFicha(suyo, table)})`;

/**
 * Cuándo se publicó el primero que se conoce. `null` si no se sabe, porque ya estaba al leer su lista. Uno
 * con un número menor que se publica después, como un especial, no la cambia.
 */
const firstPublishedAt = (table: FichaColumns) =>
  ofEpisodios(
    table,
    sql`case when min(${suyo.number}) = min(case when ${suyo.publishedAt} is not null then ${suyo.number} end)
      then min(${suyo.publishedAt}) end`,
  );

/**
 * El primero que se conoce es el primero que tiene. En los Últimos agregados sale uno cualquiera: si no es
 * el 1, hay que haber leído su lista.
 */
const isFirstKnown = (table: typeof ficha) =>
  sql`(coalesce(${table.listedCount}, 0) > 0 or ${ofEpisodios(table, sql`min(${suyo.number})`)} <= 1)`;

/**
 * Desde cuándo es nuevo el Anime de una fila de `anime_nuevo`, con su Ficha. La regla está solo aquí. Cuenta
 * desde que su Sitio lo añadió, salvo que lo anunciara antes de tener Episodios: si una Revisión lo vio sin
 * ninguno, desde que se detectó el primero; si no, desde que se publicó.
 */
const sinceOf = (table: typeof animeNuevo, suya: typeof ficha) =>
  sql`case
      when ${table.emptyAt} is not null
        then coalesce(${ofEpisodios(table, sql`min(${suyo.detectedAt})`)}, ${table.addedAt})
      when ${isFirstKnown(suya)}
        then max(${table.addedAt}, coalesce(${firstPublishedAt(table)}, 0))
      else ${table.addedAt}
    end`.mapWith(table.addedAt);

/** Todavía es nuevo el que cuenta desde esa hora, con el reloj de la API. */
const isStillNew = (since: SQLWrapper) => sql`${since} >= ${Date.now() - animeNuevoMs}`;

/** Sin leer su lista no se sabe si es nuevo, o desde cuándo: lo sería si el primero que se conoce lo es. */
const isUndecided = (table: typeof animeNuevo, suya: typeof ficha) =>
  and(
    isNull(table.emptyAt),
    not(isFirstKnown(suya)),
    sql`${firstPublishedAt(table)} > ${table.addedAt}`,
    isStillNew(firstPublishedAt(table)),
  );

/** Los que ve un Usuario, del más nuevo al más antiguo. */
async function findAnimesNuevos(db: Db, userId: string): Promise<AnimeNuevo[]> {
  const since = sinceOf(animeNuevo, ficha);
  const hasEpisodio = sql`exists (select 1 from ${episodio}
    where ${isOfAnime(episodio, userId, animeNuevo)})`;
  const isFollowed = sql`exists (select 1 from ${seguimiento}
    where ${and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, userId, animeNuevo))})`;
  const rows = await db
    .select({
      ...{ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title, imageUrl: ficha.imageUrl },
      fichas: fichasJson(userId, animeNuevo),
      descarte: descarteOf(userId, animeNuevo),
      since,
    })
    .from(animeNuevo)
    .innerJoin(ficha, isOfFicha(ficha, animeNuevo))
    .where(and(isStillNew(since), hasEpisodio, not(isFollowed)))
    .orderBy(desc(since), asc(ficha.slug));
  return rows
    .filter(({ descarte }) => descarte !== "discarded")
    .map(({ descarte, ...row }) => ({
      ...row,
      fichas: readFichas(row.fichas),
      since: row.since.toISOString(),
      ...(descarte === "restored" && { isRestored: true }),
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
 * Anota que una Revisión leyó esa Ficha y su lista estaba vacía. Si ya se le conoce algún Episodio no se vio
 * sin ellos: es la lista, que todavía no lo trae.
 */
export const markEmpty = (db: Db, ref: FichaRef) =>
  db
    .update(animeNuevo)
    .set({ emptyAt: new Date() })
    .where(and(isOfFicha(animeNuevo, ref), isNull(animeNuevo.emptyAt), hasNoEpisodios(ref)));

/**
 * Las Fichas que hay que leer: de los que se subieron desde esa hora, las que no tienen ningún Episodio y las
 * de los que se van a mostrar sin su carátula; de cualquiera, también si ya no está en la lista, las que hacen
 * falta para saber desde cuándo es nuevo.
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
      or(
        and(
          gte(animeNuevo.listedAt, listedSince),
          or(
            hasNoEpisodios(animeNuevo),
            and(isStillNew(sinceOf(animeNuevo, ficha)), isNull(ficha.imageUrl)),
          ),
        ),
        isUndecided(animeNuevo, ficha),
      ),
    )
    // Si se corta, que falten los menos nuevos.
    .orderBy(desc(animeNuevo.addedAt), asc(ficha.slug));
