import {
  type AnimeEnCola,
  type DescargaReport,
  descargaReport,
  descargasPath,
} from "@rice-anime/shared";
import { and, asc, eq, gt, gte, inArray, notExists, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import type { Db } from "./db/db.ts";
import { anime, descarga, dispositivo, episodio, seguimiento } from "./db/schema.ts";
import { readDispositivoId } from "./dispositivo.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/** Las Descargas de un Dispositivo del Usuario de la sesión. */
export function descargasRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(descargasPath, requireSession({ db, auth }), async (c) =>
    c.json<AnimeEnCola[]>(await findCola(db, c.var.user.id, readDispositivoId(c))),
  );

  routes.post(descargasPath, requireSession({ db, auth }), async (c) => {
    const dispositivoId = readDispositivoId(c);
    const report = await readBody(c, descargaReport);
    const isSaved = await saveDescarga(db, { userId: c.var.user.id, dispositivoId }, report);
    if (!isSaved) throw new HTTPException(404);
    return c.body(null, 204);
  });

  return routes;
}

/** Registra una Descarga que terminó. Devuelve `false` si no existe el Dispositivo o el Episodio. */
async function saveDescarga(
  db: Db,
  owner: { userId: string; dispositivoId: string },
  { slug, startedAt, ...report }: DescargaReport,
) {
  const [found] = await db
    .select({ id: dispositivo.id })
    .from(dispositivo)
    .innerJoin(episodio, and(eq(episodio.animeSlug, slug), eq(episodio.number, report.number)))
    .where(and(eq(dispositivo.userId, owner.userId), eq(dispositivo.id, owner.dispositivoId)));
  if (!found) return false;
  await db
    .insert(descarga)
    .values({
      ...owner,
      ...report,
      animeSlug: slug,
      startedAt: new Date(startedAt),
      finishedAt: new Date(),
    })
    .onConflictDoNothing();
  return true;
}

/**
 * Los Episodios atrasados de un Dispositivo. Si no descarga, su `downloadsSince` es `null`, ninguna
 * fecha es posterior y no sale nada. Hay una fila por Anime: uno muy largo son más de mil Episodios.
 */
async function findCola(db: Db, userId: string, dispositivoId: string): Promise<AnimeEnCola[]> {
  const isFinished = db
    .select({ id: descarga.id })
    .from(descarga)
    .where(
      and(
        eq(descarga.userId, dispositivo.userId),
        eq(descarga.dispositivoId, dispositivo.id),
        eq(descarga.animeSlug, episodio.animeSlug),
        eq(descarga.number, episodio.number),
        inArray(descarga.result, ["completed", "cancelled"]),
      ),
    );
  const rows = await db
    .select({
      slug: anime.slug,
      title: anime.title,
      startEpisodio: seguimiento.startEpisodio,
      episodios: sql<string>`json_group_array(${episodio.number})`,
    })
    .from(dispositivo)
    .innerJoin(seguimiento, eq(seguimiento.userId, dispositivo.userId))
    .innerJoin(anime, eq(anime.slug, seguimiento.animeSlug))
    .innerJoin(
      episodio,
      and(
        eq(episodio.animeSlug, seguimiento.animeSlug),
        gte(episodio.number, seguimiento.startEpisodio),
        eq(episodio.special, false),
      ),
    )
    .where(
      and(
        eq(dispositivo.userId, userId),
        eq(dispositivo.id, dispositivoId),
        or(
          gt(episodio.detectedAt, dispositivo.downloadsSince),
          gt(seguimiento.createdAt, dispositivo.downloadsSince),
        ),
        notExists(isFinished),
      ),
    )
    .groupBy(anime.slug)
    .orderBy(asc(anime.slug));

  return rows.map(({ episodios, ...row }) => ({
    ...row,
    episodios: (JSON.parse(episodios) as number[]).sort((a, b) => a - b),
  }));
}
