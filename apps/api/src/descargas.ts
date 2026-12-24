import {
  type AnimeEnCola,
  type AnimeEnDispositivo,
  animeDescargasPath,
  animeEnDispositivosPath,
  type DescargaRegistrada,
  type DescargaReport,
  descargaReport,
  descargasPath,
  faltanPath,
  faltanRequest,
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
  not,
  notExists,
  or,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { type Context, Hono } from "hono";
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

/** El Dispositivo que hace la petición, con el Usuario de la sesión. */
const ownerOf = (c: Context<SessionEnv>): Owner => ({
  userId: c.var.user.id,
  dispositivoId: readDispositivoId(c),
});

/** Las Descargas de un Dispositivo, de un Anime. Los valores pueden ser columnas de otra tabla. */
const descargaOf = (
  owner: Record<keyof Owner, string | SQLWrapper>,
  animeSlug: string | SQLWrapper,
) =>
  and(
    eq(descarga.userId, owner.userId),
    eq(descarga.dispositivoId, owner.dispositivoId),
    eq(descarga.animeSlug, animeSlug),
  );

/** Las Descargas de un Dispositivo del Usuario de la sesión. */
export function descargasRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(descargasPath, requireSession({ db, auth }), async (c) =>
    c.json<AnimeEnCola[]>(await findCola(db, ownerOf(c))),
  );

  routes.get(animeDescargasPath(":slug"), requireSession({ db, auth }), async (c) =>
    c.json<DescargaRegistrada[]>(
      await findAnimeDescargas(db, ownerOf(c), readSlug(c.req.param("slug"))),
    ),
  );

  routes.get(animeEnDispositivosPath(":slug"), requireSession({ db, auth }), async (c) => {
    ownerOf(c);
    const slug = readSlug(c.req.param("slug"));
    return c.json<AnimeEnDispositivo[]>(await findEnDispositivos(db, c.var.user.id, slug));
  });

  routes.post(descargasPath, requireSession({ db, auth }), async (c) => {
    const owner = ownerOf(c);
    const report = await readBody(c, descargaReport);
    const isSaved = await saveDescarga(db, owner, report);
    if (!isSaved) throw new HTTPException(404);
    return c.body(null, 204);
  });

  routes.post(solicitudesPath, requireSession({ db, auth }), async (c) => {
    const owner = ownerOf(c);
    const wanted = await readBody(c, solicitudBody);
    const isSaved = await saveSolicitud(db, owner, wanted);
    if (!isSaved) throw new HTTPException(409);
    return c.body(null, 204);
  });

  routes.post(faltanPath, requireSession({ db, auth }), async (c) => {
    const owner = ownerOf(c);
    const { slug } = await readBody(c, faltanRequest);
    const isFollowed = await saveFaltan(db, owner, slug);
    if (!isFollowed) throw new HTTPException(409);
    return c.body(null, 204);
  });

  return routes;
}

/**
 * Cómo terminó la última Descarga de cada Episodio de un Anime y, si no fue exitosa, también la última
 * exitosa que tuviera.
 */
async function findAnimeDescargas(
  db: Db,
  owner: Owner,
  slug: string,
): Promise<DescargaRegistrada[]> {
  const isCompleted = eq(descarga.result, "completed");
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
    .where(descargaOf(owner, slug))
    .groupBy(descarga.number, isCompleted)
    .as("lasts");
  const [found] = await db
    .select({
      descargas: sql<string>`json_group_array(json_object(
        'number', ${lasts.number}, 'result', ${lasts.result}, 'reason', ${lasts.reason},
        'attempts', ${lasts.attempts}, 'sizeBytes', ${lasts.sizeBytes},
        'finishedAt', ${lasts.finishedAt}, 'id', ${lasts.last}
      ))`,
    })
    .from(lasts);
  type Row = Omit<DescargaRegistrada, "finishedAt"> & { finishedAt: number; id: number };
  const rows = JSON.parse(found?.descargas ?? "[]") as Row[];
  const completedIds = new Map(
    rows.flatMap(({ number, result, id }) => (result === "completed" ? [[number, id]] : [])),
  );
  return rows
    .filter(({ number, id }) => id >= (completedIds.get(number) ?? 0))
    .sort((a, b) => a.number - b.number || a.id - b.id)
    .map(({ id: _, ...row }) => ({ ...row, finishedAt: new Date(row.finishedAt).toISOString() }));
}

/** Lo que pasó con cada Episodio de un Anime en cada Dispositivo de un Usuario. */
async function findEnDispositivos(
  db: Db,
  userId: string,
  slug: string,
): Promise<AnimeEnDispositivo[]> {
  const ofDispositivo = { userId: dispositivo.userId, dispositivoId: dispositivo.id };
  // La última exitosa o, si no hay, la última. Con un solo `max`, SQLite toma lo demás de esa fila.
  const shown = db
    .select({
      dispositivoId: descarga.dispositivoId,
      number: descarga.number,
      result: descarga.result,
      finishedAt: descarga.finishedAt,
      order: sql`max((${descarga.result} = 'completed') * 1000000000000 + ${descarga.id})`.as(
        "shown_order",
      ),
    })
    .from(dispositivo)
    .innerJoin(descarga, descargaOf(ofDispositivo, slug))
    .where(eq(dispositivo.userId, userId))
    .groupBy(descarga.dispositivoId, descarga.number)
    .as("shown");
  // Una fila por Dispositivo: un Anime muy largo son más de mil Episodios.
  const rows = await db
    .select({
      dispositivoId: shown.dispositivoId,
      episodios: sql<string>`json_group_array(json_object(
        'number', ${shown.number}, 'result', ${shown.result}, 'finishedAt', ${shown.finishedAt}
      ))`,
    })
    .from(shown)
    .groupBy(shown.dispositivoId);
  type Row = Omit<AnimeEnDispositivo["episodios"][number], "finishedAt"> & { finishedAt: number };
  return rows.map(({ dispositivoId, episodios }) => ({
    dispositivoId,
    episodios: (JSON.parse(episodios) as Row[])
      .sort((a, b) => a.number - b.number)
      .map((one) => ({ ...one, finishedAt: new Date(one.finishedAt).toISOString() })),
  }));
}

type LastDescarga = { result: string; hadCompleted: number };

/**
 * De qué puede venir cada una: solo se reintenta lo que no salió bien, y solo se vuelve a descargar lo
 * que ya bajó, aunque después se cancelara o fallara otra. Lo que nunca bajó bien se puede descargar.
 */
const canAsk: Record<SolicitudKind, (last: LastDescarga | undefined) => boolean> = {
  retry: (last) => last !== undefined && last.result !== "completed",
  redownload: (last) => last?.hadCompleted === 1,
  download: (last) => last?.hadCompleted !== 1,
};

/** Guarda lo que se pide a mano. Devuelve `false` si no se puede pedir después de lo que pasó antes. */
async function saveSolicitud(db: Db, owner: Owner, { slug, ...wanted }: Solicitud) {
  const [last] = await db
    .select({
      result: descarga.result,
      hadCompleted: sql<number>`max(${descarga.result} = 'completed') over ()`,
    })
    .from(descarga)
    .where(and(descargaOf(owner, slug), eq(descarga.number, wanted.number)))
    .orderBy(desc(descarga.id))
    .limit(1);
  if (!canAsk[wanted.kind](last)) return false;
  // Una Descarga anterior ya prueba que existen.
  if (!last && !(await canDownload(db, owner, slug, wanted.number))) return false;
  const requestedAt = new Date();
  await db
    .insert(solicitud)
    .values({ ...owner, animeSlug: slug, number: wanted.number, requestedAt })
    .onConflictDoUpdate({
      target: [solicitud.userId, solicitud.dispositivoId, solicitud.animeSlug, solicitud.number],
      set: { requestedAt },
    });
  return true;
}

/**
 * Pide los Episodios que le faltan de un Anime a un Dispositivo, en una sola escritura. Los que ya están
 * en la cola no se tocan. Devuelve `false` si el Usuario no lo sigue: no hay desde dónde contar.
 */
async function saveFaltan(db: Db, { userId, dispositivoId }: Owner, slug: string) {
  const [followed] = await db
    .select({ slug: seguimiento.animeSlug })
    .from(seguimiento)
    .where(and(eq(seguimiento.userId, userId), eq(seguimiento.animeSlug, slug)));
  if (!followed) return false;
  const { hadCompleted, isPending } = colaConditions(db);
  const requestedAt = new Date();
  await db
    .insert(solicitud)
    .select(
      db
        .select({
          userId: dispositivo.userId,
          dispositivoId: dispositivo.id,
          animeSlug: episodio.animeSlug,
          number: episodio.number,
          requestedAt: sql`${requestedAt.getTime()}`.as("requested_at"),
        })
        .from(dispositivo)
        .innerJoin(episodio, eq(episodio.animeSlug, slug))
        .innerJoin(seguimiento, isSeguimiento)
        .leftJoin(solicitud, isSolicitud)
        .where(
          and(
            eq(dispositivo.userId, userId),
            eq(dispositivo.id, dispositivoId),
            gte(episodio.number, seguimiento.startEpisodio),
            eq(episodio.special, false),
            not(hadCompleted),
            // Si no descarga solo, sus comparaciones dan NULL, y `not` no lo contaría.
            sql`(${isPending}) is not true`,
          ),
        ),
    )
    .onConflictDoUpdate({
      target: [solicitud.userId, solicitud.dispositivoId, solicitud.animeSlug, solicitud.number],
      set: { requestedAt },
    });
  return true;
}

/** Existen el Dispositivo y el Episodio. */
async function canDownload(db: Db, owner: Owner, slug: string, number: number) {
  const [found] = await db
    .select({ id: dispositivo.id })
    .from(dispositivo)
    .innerJoin(episodio, and(eq(episodio.animeSlug, slug), eq(episodio.number, number)))
    .where(and(eq(dispositivo.userId, owner.userId), eq(dispositivo.id, owner.dispositivoId)));
  return found !== undefined;
}

/** Registra una Descarga que terminó. Devuelve `false` si no existe el Dispositivo o el Episodio. */
async function saveDescarga(db: Db, owner: Owner, { slug, startedAt, ...report }: DescargaReport) {
  if (!(await canDownload(db, owner, slug, report.number))) return false;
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

/** El Seguimiento de un Episodio, del Usuario de un Dispositivo. */
const isSeguimiento = and(
  eq(seguimiento.userId, dispositivo.userId),
  eq(seguimiento.animeSlug, episodio.animeSlug),
);
/** Lo que se pidió a mano de un Episodio en un Dispositivo. */
const isSolicitud = and(
  eq(solicitud.userId, dispositivo.userId),
  eq(solicitud.dispositivoId, dispositivo.id),
  eq(solicitud.animeSlug, episodio.animeSlug),
  eq(solicitud.number, episodio.number),
);

/**
 * Qué es de un Episodio en un Dispositivo. Son condiciones para una consulta que una a los dos con su
 * Seguimiento y su solicitud.
 */
function colaConditions(db: Db) {
  const revisedAt = db.select({ at: revision.lastCompletedAt }).from(revision);
  const ofEpisodio = and(
    descargaOf({ userId: dispositivo.userId, dispositivoId: dispositivo.id }, episodio.animeSlug),
    eq(descarga.number, episodio.number),
  );
  /** Una que ya terminó, y por la que ese Episodio no toca. Una solicitud posterior la deja atrás. */
  const isFinished = db
    .select({ id: descarga.id })
    .from(descarga)
    .where(
      and(
        ofEpisodio,
        or(isNull(solicitud.requestedAt), gte(descarga.finishedAt, solicitud.requestedAt)),
        // Una fallida solo cuenta hasta que se complete una Revisión.
        or(
          inArray(descarga.result, ["completed", "cancelled"]),
          // Pedida a mano: hasta que el Usuario mueva el archivo ajeno, volvería a fallar siempre.
          and(isNotNull(solicitud.requestedAt), eq(descarga.reason, "foreign-file")),
          sql`${descarga.finishedAt} >= coalesce((${revisedAt}), 0)`,
        ),
      ),
    );
  /** Un Episodio atrasado. Nunca lo es si el Dispositivo no descarga solo. */
  const isFollowed = and(
    gte(episodio.number, seguimiento.startEpisodio),
    eq(episodio.special, false),
    or(
      gt(episodio.detectedAt, dispositivo.downloadsSince),
      gt(seguimiento.createdAt, dispositivo.downloadsSince),
    ),
  );
  return {
    /** Ya bajó bien alguna vez: si está en la cola, se pidió volver a descargarlo. */
    hadCompleted: exists(
      db
        .select({ id: descarga.id })
        .from(descarga)
        .where(and(ofEpisodio, eq(descarga.result, "completed"))),
    ),
    /** Está en la cola. */
    isPending: and(or(isFollowed, isNotNull(solicitud.requestedAt)), notExists(isFinished)),
  };
}

/**
 * Las Descargas que le tocan a un Dispositivo: sus Episodios atrasados, si descarga solo, y lo que se
 * pidió a mano. Hay una fila por Anime: uno muy largo son más de mil Episodios.
 */
async function findCola(db: Db, { userId, dispositivoId }: Owner): Promise<AnimeEnCola[]> {
  const { hadCompleted, isPending } = colaConditions(db);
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
      requested: sql<string>`json_group_array(${episodio.number}) filter (where ${solicitud.requestedAt} is not null)`,
    })
    .from(dispositivo)
    // Sin esto recorrería todo el Catálogo.
    .innerJoin(anime, or(inArray(anime.slug, followed), inArray(anime.slug, requested)))
    .innerJoin(episodio, eq(episodio.animeSlug, anime.slug))
    .leftJoin(seguimiento, isSeguimiento)
    .leftJoin(solicitud, isSolicitud)
    .where(and(eq(dispositivo.userId, userId), eq(dispositivo.id, dispositivoId), isPending))
    .groupBy(anime.slug)
    .orderBy(asc(anime.slug));

  const numbers = (json: string) => (JSON.parse(json) as number[]).sort((a, b) => a - b);
  return rows.map(({ episodios, again, requested, ...row }) => ({
    ...row,
    episodios: numbers(episodios),
    again: numbers(again),
    requested: numbers(requested),
  }));
}
