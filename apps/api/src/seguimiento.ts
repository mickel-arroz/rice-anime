import {
  type FichaRef,
  nextEpisodio,
  recentEpisodiosCount,
  type Seguimiento,
  seguimientoPath,
  seguimientoRequest,
  seguimientosPath,
} from "@rice-anime/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import { fichaParams, isOfFicha, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { episodio, ficha, seguimiento, solicitud } from "./db/schema.ts";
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
      .select({ last: sql<number | null>`(${lastEpisodio("number", ref)})` })
      .from(ficha)
      .where(isOfFicha(ficha, ref));
    if (!found) throw new HTTPException(404);
    // No se exige que exista: un Sitio puede saltarse un número, y "solo nuevos" aún no salió.
    if (startEpisodio > nextEpisodio(found.last)) throw new HTTPException(400);

    const userId = c.var.user.id;
    await db
      .insert(seguimiento)
      .values({ userId, ...ref, startEpisodio, createdAt: new Date() })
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
        .where(and(eq(seguimiento.userId, userId), isOfFicha(seguimiento, ref))),
      // Si no, un "Reintentar" que vuelve a fallar volvería a la cola con cada Revisión.
      db.delete(solicitud).where(and(eq(solicitud.userId, userId), isOfFicha(solicitud, ref))),
    ]);
    return c.body(null, 204);
  });

  return routes;
}

/** Subconsulta con un dato del último Episodio no especial de una Ficha. */
const lastEpisodio = (column: "number" | "detected_at", ref: FichaRef | typeof ficha) =>
  sql`select ${sql.raw(column)} from ${episodio}
    where ${isOfFicha(episodio, ref)} and not special order by number desc limit 1`;

/**
 * Los Seguimientos de un Usuario, o solo el de una Ficha. Todo sale de una consulta: la clave de
 * `episodio` va por Ficha y número, así que de cada una solo se leen sus últimas filas.
 */
async function findSeguimientos(db: Db, userId: string, ref?: FichaRef): Promise<Seguimiento[]> {
  const rows = await db
    .select({
      sitio: ficha.sitio,
      slug: ficha.slug,
      title: ficha.title,
      imageUrl: ficha.imageUrl,
      startEpisodio: seguimiento.startEpisodio,
      createdAt: seguimiento.createdAt,
      last: sql<number | null>`(${lastEpisodio("number", ficha)})`,
      lastDetectedAt: sql<number | null>`(${lastEpisodio("detected_at", ficha)})`,
      recent: sql<string>`(
        select json_group_array(number) from (
          select number from episodio
          where ${isOfFicha(episodio, ficha)} order by number desc limit ${recentEpisodiosCount}
        )
      )`,
    })
    .from(seguimiento)
    .innerJoin(ficha, isOfFicha(ficha, seguimiento))
    .where(and(eq(seguimiento.userId, userId), ref && isOfFicha(seguimiento, ref)))
    .orderBy(desc(seguimiento.createdAt), ficha.slug, ficha.sitio);

  return rows.map(({ last, lastDetectedAt, recent, createdAt, ...row }) => ({
    ...row,
    createdAt: createdAt.toISOString(),
    lastEpisodio:
      last === null || lastDetectedAt === null
        ? null
        : { number: last, detectedAt: new Date(lastDetectedAt).toISOString() },
    recentEpisodios: (JSON.parse(recent) as number[]).sort((a, b) => a - b),
  }));
}
