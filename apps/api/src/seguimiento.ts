import {
  type FichaRef,
  nextEpisodio,
  recentEpisodiosCount,
  type Seguimiento,
  seguimientoPath,
  seguimientoRequest,
  seguimientosPath,
  sitioPrincipal,
} from "@rice-anime/shared";
import { and, desc, eq, exists, type SQLWrapper, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  detectedAtOf,
  fichasJson,
  isOfAnime,
  isPrincipalOf,
  isSeguimientoOf,
  readFichas,
} from "./anime.ts";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import { fichaParams, isOfFicha, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { emparejamiento, episodio, ficha, seguimiento, solicitud } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/** Los Seguimientos del Usuario de la sesión. Nada de la petición dice de quién son. */
export function seguimientoRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const path = seguimientoPath(fichaParams);

  routes.get(seguimientosPath, requireSession({ db, auth }), async (c) =>
    c.json<Seguimiento[]>(await findSeguimientos(db, c.var.user.id)),
  );

  routes.put(path, requireSession({ db, auth }), async (c) => {
    const ref = readFichaRef(c);
    const { startEpisodio } = await readBody(c, seguimientoRequest);

    const [found] = await db
      .select({ last: sql<number | null>`(${lastEpisodio(episodio.number, ref)})` })
      .from(ficha)
      .where(isOfFicha(ficha, ref));
    if (!found) throw new HTTPException(404);
    // No se exige que exista: un Sitio puede saltarse un número, y "solo nuevos" aún no salió.
    if (startEpisodio > nextEpisodio(found.last)) throw new HTTPException(400);

    const userId = c.var.user.id;
    const [followed] = await db
      .select({ sitio: seguimiento.sitio, slug: seguimiento.slug })
      .from(seguimiento)
      .where(isSeguimientoOf(userId, ref));
    await db
      .insert(seguimiento)
      // Si ya sigue el Anime desde otra Ficha, es ese el que cambia.
      .values({ userId, ...(followed ?? ref), startEpisodio, createdAt: new Date() })
      .onConflictDoUpdate({
        target: [seguimiento.userId, seguimiento.sitio, seguimiento.slug],
        set: { startEpisodio },
      });
    const [saved] = await findSeguimientos(db, userId, ref);
    // Otro Dispositivo pudo borrarlo justo después.
    if (!saved) throw new HTTPException(409);
    return c.json<Seguimiento>(saved);
  });

  routes.delete(path, requireSession({ db, auth }), async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    await db.batch([
      db
        .delete(seguimiento)
        .where(and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, ref))),
      // Si no, un "Reintentar" que vuelve a fallar volvería a la cola con cada Revisión.
      db.delete(solicitud).where(and(eq(solicitud.userId, userId), isOfAnime(solicitud, ref))),
    ]);
    return c.body(null, 204);
  });

  return routes;
}

/** Subconsulta con un dato del último Episodio no especial de un Anime. */
const lastEpisodio = (data: SQLWrapper, ref: FichaRef | typeof seguimiento) =>
  sql`select ${data} from ${episodio}
    where ${isOfAnime(episodio, ref)} and not ${episodio.special}
    order by ${episodio.number} desc limit 1`;

/** Los Seguimientos de un Usuario, uno por Anime, o solo el del Anime de una Ficha. */
async function findSeguimientos(db: Db, userId: string, ref?: FichaRef): Promise<Seguimiento[]> {
  const rows = await db
    .select({
      sitio: ficha.sitio,
      slug: ficha.slug,
      fichas: fichasJson(seguimiento),
      isSoloEnRespaldo: exists(
        db
          .select({ result: emparejamiento.result })
          .from(emparejamiento)
          .where(
            and(
              isOfFicha(emparejamiento, seguimiento),
              eq(emparejamiento.otroSitio, sitioPrincipal.id),
              eq(emparejamiento.result, "missing"),
            ),
          ),
      ).mapWith(Boolean),
      title: ficha.title,
      imageUrl: ficha.imageUrl,
      startEpisodio: seguimiento.startEpisodio,
      createdAt: seguimiento.createdAt,
      last: sql<number | null>`(${lastEpisodio(episodio.number, seguimiento)})`,
      lastDetectedAt: sql<number | null>`(${lastEpisodio(detectedAtOf(episodio), seguimiento)})`,
      recent: sql<string>`(
        select json_group_array(number) from (
          select distinct number from episodio
          where ${isOfAnime(episodio, seguimiento)}
          order by number desc limit ${recentEpisodiosCount}
        )
      )`,
    })
    .from(seguimiento)
    .innerJoin(ficha, isPrincipalOf(ficha, seguimiento))
    .where(and(eq(seguimiento.userId, userId), isSeguimientoOf(userId, ref ?? seguimiento)))
    .orderBy(desc(seguimiento.createdAt), ficha.slug, ficha.sitio);

  return rows.map(({ fichas, last, lastDetectedAt, recent, createdAt, ...row }) => ({
    ...row,
    fichas: readFichas(fichas),
    createdAt: createdAt.toISOString(),
    lastEpisodio:
      last === null || lastDetectedAt === null
        ? null
        : { number: last, detectedAt: new Date(lastDetectedAt).toISOString() },
    recentEpisodios: (JSON.parse(recent) as number[]).sort((a, b) => a - b),
  }));
}
