import {
  type AnimeEnCola,
  animeDescargasPath,
  type DescargaRegistrada,
  type DescargaReport,
  type DescargaResult,
  descargaReport,
  descargasPath,
  type Solicitud,
  type SolicitudKind,
  solicitud as solicitudBody,
  solicitudesPath,
} from "@rice-anime/shared";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import { readSlug } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import {
  anime,
  descarga,
  dispositivo,
  episodio,
  revision,
  seguimiento,
  solicitud,
} from "./db/schema.ts";
import { readDispositivoId } from "./dispositivo.ts";
import { requireSession, type SessionEnv } from "./session.ts";

interface Owner {
  userId: string;
  dispositivoId: string;
}

/** Las Descargas de un Dispositivo del Usuario de la sesión. */
export function descargasRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(descargasPath, requireSession({ db, auth }), async (c) =>
    c.json<AnimeEnCola[]>(await findCola(db, c.var.user.id, readDispositivoId(c))),
  );

  routes.get(animeDescargasPath(":slug"), requireSession({ db, auth }), async (c) => {
    const owner = { userId: c.var.user.id, dispositivoId: readDispositivoId(c) };
    return c.json<DescargaRegistrada[]>(
      await findAnimeDescargas(db, owner, readSlug(c.req.param("slug"))),
    );
  });

  routes.post(descargasPath, requireSession({ db, auth }), async (c) => {
    const dispositivoId = readDispositivoId(c);
    const report = await readBody(c, descargaReport);
    const isSaved = await saveDescarga(db, { userId: c.var.user.id, dispositivoId }, report);
    if (!isSaved) throw new HTTPException(404);
    return c.body(null, 204);
  });

  routes.post(solicitudesPath, requireSession({ db, auth }), async (c) => {
    const dispositivoId = readDispositivoId(c);
    const wanted = await readBody(c, solicitudBody);
    const isSaved = await saveSolicitud(db, { userId: c.var.user.id, dispositivoId }, wanted);
    if (!isSaved) throw new HTTPException(409);
    return c.body(null, 204);
  });

  return routes;
}

/** Cómo terminó la última Descarga de cada Episodio de un Anime. */
async function findAnimeDescargas(
  db: Db,
  owner: Owner,
  slug: string,
): Promise<DescargaRegistrada[]> {
  // En un solo JSON, como los Episodios del Catálogo. Con `max`, SQLite toma lo demás de esa fila.
  const lasts = db
    .select({
      number: descarga.number,
      result: descarga.result,
      reason: descarga.reason,
      attempts: descarga.attempts,
      sizeBytes: descarga.sizeBytes,
      finishedAt: descarga.finishedAt,
      last: sql`max(${descarga.id})`.as("last"),
    })
    .from(descarga)
    .where(
      and(
        eq(descarga.userId, owner.userId),
        eq(descarga.dispositivoId, owner.dispositivoId),
        eq(descarga.animeSlug, slug),
      ),
    )
    .groupBy(descarga.number)
    .as("lasts");
  const [found] = await db
    .select({
      descargas: sql<string>`json_group_array(json_object(
        'number', ${lasts.number}, 'result', ${lasts.result}, 'reason', ${lasts.reason},
        'attempts', ${lasts.attempts}, 'sizeBytes', ${lasts.sizeBytes},
        'finishedAt', ${lasts.finishedAt}
      ))`,
    })
    .from(lasts);
  type Row = Omit<DescargaRegistrada, "finishedAt"> & { finishedAt: number };
  return (JSON.parse(found?.descargas ?? "[]") as Row[])
    .sort((a, b) => a.number - b.number)
    .map((row) => ({ ...row, finishedAt: new Date(row.finishedAt).toISOString() }));
}

/** De qué puede venir cada una: solo se reintenta lo que no salió bien. */
const askable: Record<SolicitudKind, DescargaResult[]> = {
  retry: ["failed", "cancelled"],
  redownload: ["completed"],
};

/** Guarda lo que se pide a mano. Devuelve `false` si no se puede pedir después de la última Descarga. */
async function saveSolicitud(db: Db, owner: Owner, { slug, ...wanted }: Solicitud) {
  const [last] = await db
    .select({ result: descarga.result })
    .from(descarga)
    .where(
      and(
        eq(descarga.userId, owner.userId),
        eq(descarga.dispositivoId, owner.dispositivoId),
        eq(descarga.animeSlug, slug),
        eq(descarga.number, wanted.number),
      ),
    )
    .orderBy(desc(descarga.id))
    .limit(1);
  if (!last || !askable[wanted.kind].includes(last.result)) return false;
  const asked = { kind: wanted.kind, requestedAt: new Date() };
  await db
    .insert(solicitud)
    .values({ ...owner, animeSlug: slug, number: wanted.number, ...asked })
    .onConflictDoUpdate({
      target: [solicitud.userId, solicitud.dispositivoId, solicitud.animeSlug, solicitud.number],
      set: asked,
    });
  return true;
}

/** Registra una Descarga que terminó. Devuelve `false` si no existe el Dispositivo o el Episodio. */
async function saveDescarga(db: Db, owner: Owner, { slug, startedAt, ...report }: DescargaReport) {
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
 * Las Descargas que le tocan a un Dispositivo: sus Episodios atrasados y lo que se pidió a mano. Si no
 * descarga, no sale nada. Hay una fila por Anime: uno muy largo son más de mil Episodios.
 */
async function findCola(db: Db, userId: string, dispositivoId: string): Promise<AnimeEnCola[]> {
  const revisedAt = db.select({ at: revision.lastCompletedAt }).from(revision);
  /** Una que ya terminó, y por la que ese Episodio no toca. Una solicitud posterior la deja atrás. */
  const isFinished = db
    .select({ id: descarga.id })
    .from(descarga)
    .where(
      and(
        eq(descarga.userId, dispositivo.userId),
        eq(descarga.dispositivoId, dispositivo.id),
        eq(descarga.animeSlug, episodio.animeSlug),
        eq(descarga.number, episodio.number),
        or(isNull(solicitud.requestedAt), gte(descarga.finishedAt, solicitud.requestedAt)),
        // Una fallida solo cuenta hasta que se complete una Revisión.
        or(
          inArray(descarga.result, ["completed", "cancelled"]),
          sql`${descarga.finishedAt} >= coalesce((${revisedAt}), 0)`,
        ),
      ),
    );
  /** Ya había bajado bien, así que se pidió volver a descargarla. */
  const hadCompleted = exists(
    db
      .select({ id: descarga.id })
      .from(descarga)
      .where(
        and(
          eq(descarga.userId, dispositivo.userId),
          eq(descarga.dispositivoId, dispositivo.id),
          eq(descarga.animeSlug, episodio.animeSlug),
          eq(descarga.number, episodio.number),
          eq(descarga.result, "completed"),
        ),
      ),
  );
  const isFollowed = and(
    gte(episodio.number, seguimiento.startEpisodio),
    eq(episodio.special, false),
    or(
      gt(episodio.detectedAt, dispositivo.downloadsSince),
      gt(seguimiento.createdAt, dispositivo.downloadsSince),
    ),
  );
  const followed = db
    .select({ slug: seguimiento.animeSlug })
    .from(seguimiento)
    .where(eq(seguimiento.userId, userId));
  const requested = db
    .select({ slug: solicitud.animeSlug })
    .from(solicitud)
    .where(and(eq(solicitud.userId, userId), eq(solicitud.dispositivoId, dispositivoId)));
  const rows = await db
    .select({
      slug: anime.slug,
      title: anime.title,
      startEpisodio: seguimiento.startEpisodio,
      episodios: sql<string>`json_group_array(${episodio.number})`,
      again: sql<string>`json_group_array(${episodio.number}) filter (where ${hadCompleted})`,
    })
    .from(dispositivo)
    // Sin esto recorrería todo el Catálogo.
    .innerJoin(anime, or(inArray(anime.slug, followed), inArray(anime.slug, requested)))
    .innerJoin(episodio, eq(episodio.animeSlug, anime.slug))
    .leftJoin(
      seguimiento,
      and(eq(seguimiento.userId, dispositivo.userId), eq(seguimiento.animeSlug, anime.slug)),
    )
    .leftJoin(
      solicitud,
      and(
        eq(solicitud.userId, dispositivo.userId),
        eq(solicitud.dispositivoId, dispositivo.id),
        eq(solicitud.animeSlug, episodio.animeSlug),
        eq(solicitud.number, episodio.number),
      ),
    )
    .where(
      and(
        eq(dispositivo.userId, userId),
        eq(dispositivo.id, dispositivoId),
        isNotNull(dispositivo.downloadsSince),
        or(isFollowed, isNotNull(solicitud.requestedAt)),
        notExists(isFinished),
      ),
    )
    .groupBy(anime.slug)
    .orderBy(asc(anime.slug));

  const numbers = (json: string) => (JSON.parse(json) as number[]).sort((a, b) => a - b);
  return rows.map(({ episodios, again, ...row }) => ({
    ...row,
    episodios: numbers(episodios),
    again: numbers(again),
  }));
}
