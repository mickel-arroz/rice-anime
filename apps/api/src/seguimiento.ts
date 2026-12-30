import {
  cardEpisodiosCount,
  type FichaRef,
  nextEpisodio,
  recentEpisodiosCount,
  type Seguimiento,
  seguimientoPath,
  seguimientoRequest,
  seguimientosPath,
} from "@rice-anime/shared";
import { and, desc, eq, type SQLWrapper, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  type Activos,
  type AnyUsuario,
  anterioresJson,
  detectedAtOf,
  fichasConEtiquetasJson,
  isOfAnime,
  isPrincipalOf,
  isSeguimientoOf,
  isSoloEnRespaldoOf,
  publishedAtOf,
  readAnteriores,
  readFichasConEtiquetas,
} from "./anime.ts";
import { readBody } from "./body.ts";
import { fichaParams, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import { episodio, ficha, seguimiento, solicitud } from "./db/schema.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";

/** Los Seguimientos del Usuario de la sesión. Nada de la petición dice de quién son. */
export function seguimientoRoutes({ db, activos, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const path = seguimientoPath(fichaParams);
  const all = selectSeguimientos(db, activos, sql.placeholder("userId")).prepare();

  routes.get(seguimientosPath, requireSession, async (c) =>
    c.json<Seguimiento[]>(
      (await all.all({ userId: c.var.user.id })).map((row) => toSeguimiento(activos, row)),
    ),
  );

  routes.put(path, requireSession, async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    const { startEpisodio } = await readBody(c, seguimientoRequest);

    const [[found], [followed]] = await db.batch([
      db
        .select({ last: sql<number | null>`(${lastEpisodio(episodio.number, userId, ref)})` })
        .from(ficha)
        .where(isOfFicha(ficha, ref)),
      db
        .select({ sitio: seguimiento.sitio, slug: seguimiento.slug })
        .from(seguimiento)
        .where(isSeguimientoOf(activos, userId, ref)),
    ]);
    if (!found) throw new HTTPException(404);
    // No se exige que exista: un Sitio puede saltarse un número, y "solo nuevos" aún no salió.
    if (startEpisodio > nextEpisodio(found.last)) throw new HTTPException(400);

    const [, [saved]] = await db.batch([
      db
        .insert(seguimiento)
        // Si ya sigue el Anime desde otra Ficha, es ese el que cambia.
        .values({ userId, ...(followed ?? ref), startEpisodio, createdAt: new Date() })
        .onConflictDoUpdate({
          target: [seguimiento.userId, seguimiento.sitio, seguimiento.slug],
          set: { startEpisodio },
        }),
      selectSeguimientos(db, activos, userId, ref),
    ]);
    // Solo falta si, desde la primera lectura, la Ficha que seguía dejó de ser del mismo Anime.
    if (!saved) throw new HTTPException(409);
    return c.json<Seguimiento>(toSeguimiento(activos, saved));
  });

  routes.delete(path, requireSession, async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    await db.batch([
      db
        .delete(seguimiento)
        .where(and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, userId, ref))),
      // Si no, un "Reintentar" que vuelve a fallar volvería a la cola con cada Revisión.
      db
        .delete(solicitud)
        .where(and(eq(solicitud.userId, userId), isOfAnime(solicitud, userId, ref))),
    ]);
    return c.body(null, 204);
  });

  return routes;
}

/** Subconsulta con lo que se pida del último Episodio no especial de un Anime. */
const lastEpisodio = (data: SQLWrapper, userId: AnyUsuario, ref: FichaRef | typeof seguimiento) =>
  // Primero se busca cuál es: al ordenar, SQLite calcularía `data` de todos.
  sql`select ${data} from (
    select sitio, slug, number, detected_at from ${episodio}
    where ${isOfAnime(episodio, userId, ref)} and not ${episodio.special}
    order by ${episodio.number} desc limit 1
  ) as ${episodio}`;

/** Un Episodio, como un JSON que lee `readLast`. */
const lastJson = (userId: AnyUsuario) =>
  sql`json_object('number', ${episodio.number}, 'detectedAt', ${detectedAtOf(userId, episodio, episodio)},
    'publishedAt', ${publishedAtOf(userId, episodio)})`;

function readLast(json: string): Seguimiento["lastEpisodio"] {
  const { number, detectedAt, publishedAt } = JSON.parse(json) as {
    number: number;
    detectedAt: number;
    publishedAt: number | null;
  };
  return {
    number,
    detectedAt: new Date(detectedAt).toISOString(),
    ...(publishedAt !== null && { publishedAt: new Date(publishedAt).toISOString() }),
  };
}

/** Los Seguimientos de un Usuario, uno por Anime, o solo el del Anime de una Ficha. */
export const selectSeguimientos = (db: Db, activos: Activos, userId: AnyUsuario, ref?: FichaRef) =>
  db
    .select({
      sitio: ficha.sitio,
      slug: ficha.slug,
      fichas: fichasConEtiquetasJson(userId, seguimiento),
      anteriores: anterioresJson(userId, seguimiento),
      isSoloEnRespaldo: isSoloEnRespaldoOf(activos, userId, seguimiento).mapWith(Boolean),
      title: ficha.title,
      imageUrl: ficha.imageUrl,
      startEpisodio: seguimiento.startEpisodio,
      createdAt: seguimiento.createdAt,
      last: sql<string | null>`(${lastEpisodio(lastJson(userId), userId, seguimiento)})`,
      recent: sql<string>`(
        select json_group_array(number) from (
          select distinct number from episodio
          where ${isOfAnime(episodio, userId, seguimiento)}
          order by number desc limit ${cardEpisodiosCount}
        )
      )`,
    })
    .from(seguimiento)
    .innerJoin(ficha, isPrincipalOf(activos, ficha, userId, seguimiento))
    .where(
      and(eq(seguimiento.userId, userId), isSeguimientoOf(activos, userId, ref ?? seguimiento)),
    )
    .orderBy(desc(seguimiento.createdAt), ficha.slug, ficha.sitio);

export function toSeguimiento(
  activos: Activos,
  found: Awaited<ReturnType<typeof selectSeguimientos>>[number],
): Seguimiento {
  const { last, recent, createdAt, ...row } = found;
  const episodios = (JSON.parse(recent) as number[]).sort((a, b) => a - b);
  const previousEpisodios = episodios.slice(0, -recentEpisodiosCount);
  return {
    ...row,
    ...readFichasConEtiquetas(activos, row.fichas),
    anteriores: readAnteriores(row.anteriores),
    createdAt: createdAt.toISOString(),
    lastEpisodio: last === null ? null : readLast(last),
    recentEpisodios: episodios.slice(-recentEpisodiosCount),
    ...(previousEpisodios.length > 0 && { previousEpisodios }),
  };
}
