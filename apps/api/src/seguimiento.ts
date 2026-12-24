import {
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
import { readSlug } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { anime, seguimiento, solicitud } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/** Los Seguimientos del Usuario de la sesión. Nada de la petición dice de quién son. */
export function seguimientoRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const path = seguimientoPath(":slug");

  routes.get(seguimientosPath, requireSession({ db, auth }), async (c) =>
    c.json<Seguimiento[]>(await findSeguimientos(db, c.var.user.id)),
  );

  routes.put(path, requireSession({ db, auth }), async (c) => {
    const slug = readSlug(c.req.param("slug"));
    const { startEpisodio } = await readBody(c, seguimientoRequest);

    const [found] = await db
      .select({ last: sql<number | null>`(${lastEpisodio("number", sql`${slug}`)})` })
      .from(anime)
      .where(eq(anime.slug, slug));
    if (!found) throw new HTTPException(404);
    // No se exige que exista: jkanime puede saltarse un número, y "solo nuevos" aún no salió.
    if (startEpisodio > nextEpisodio(found.last)) throw new HTTPException(400);

    const userId = c.var.user.id;
    await db
      .insert(seguimiento)
      .values({ userId, animeSlug: slug, startEpisodio, createdAt: new Date() })
      .onConflictDoUpdate({
        target: [seguimiento.userId, seguimiento.animeSlug],
        set: { startEpisodio },
      });
    const [saved] = await findSeguimientos(db, userId, slug);
    // Otro Dispositivo pudo borrarlo justo después.
    if (!saved) throw new HTTPException(409);
    return c.json<Seguimiento>(saved);
  });

  routes.delete(path, requireSession({ db, auth }), async (c) => {
    const slug = readSlug(c.req.param("slug"));
    const userId = c.var.user.id;
    await db.batch([
      db
        .delete(seguimiento)
        .where(and(eq(seguimiento.userId, userId), eq(seguimiento.animeSlug, slug))),
      // Si no, un "Reintentar" que vuelve a fallar volvería a la cola con cada Revisión.
      db.delete(solicitud).where(and(eq(solicitud.userId, userId), eq(solicitud.animeSlug, slug))),
    ]);
    return c.body(null, 204);
  });

  return routes;
}

/** Subconsulta con un dato del último Episodio no especial de un Anime. */
const lastEpisodio = (column: "number" | "detected_at", slug: ReturnType<typeof sql>) =>
  sql`select ${sql.raw(column)} from episodio
    where anime_slug = ${slug} and not special order by number desc limit 1`;

/**
 * Los Seguimientos de un Usuario, o solo el de un Anime. Todo sale de una consulta: la clave de
 * `episodio` va por Anime y número, así que de cada Anime solo se leen sus últimas filas.
 */
async function findSeguimientos(db: Db, userId: string, slug?: string): Promise<Seguimiento[]> {
  const animeSlug = sql`${anime.slug}`;
  const rows = await db
    .select({
      slug: anime.slug,
      title: anime.title,
      imageUrl: anime.imageUrl,
      startEpisodio: seguimiento.startEpisodio,
      createdAt: seguimiento.createdAt,
      last: sql<number | null>`(${lastEpisodio("number", animeSlug)})`,
      lastDetectedAt: sql<number | null>`(${lastEpisodio("detected_at", animeSlug)})`,
      recent: sql<string>`(
        select json_group_array(number) from (
          select number from episodio
          where anime_slug = ${animeSlug} order by number desc limit ${recentEpisodiosCount}
        )
      )`,
    })
    .from(seguimiento)
    .innerJoin(anime, eq(anime.slug, seguimiento.animeSlug))
    .where(
      and(
        eq(seguimiento.userId, userId),
        slug === undefined ? undefined : eq(seguimiento.animeSlug, slug),
      ),
    )
    .orderBy(desc(seguimiento.createdAt), anime.slug);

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
