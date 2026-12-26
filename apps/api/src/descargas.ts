import {
  type AnimeEnCola,
  type AnimeEnDispositivo,
  animeDescargasPath,
  animeEnDispositivosPath,
  type DescargaRegistrada,
  type DescargaReport,
  descargaReport,
  descargasPath,
  episodioGraceMs,
  type FichaRef,
  faltanPath,
  faltanRequest,
  isSameFicha,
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
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  anterioresJson,
  detectedAtOf,
  fichasJson,
  isOfAnime,
  isOfAnyAnime,
  isPrincipalOf,
  isSeguimientoOf,
  readAnteriores,
  readFichas,
  sitioOrder,
} from "./anime.ts";
import { readBody } from "./body.ts";
import { fichaParams, insertEpisodios, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import {
  descarga,
  dispositivo,
  episodio,
  ficha,
  fichaAnterior,
  revision,
  seguimiento,
  solicitud,
} from "./db/schema.ts";
import { ownerOf } from "./dispositivo.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { isLinked, type Owner } from "./vinculo.ts";

/**
 * Las Descargas de un Dispositivo, del Anime de una Ficha: el mismo número es el mismo Episodio en todas
 * las suyas. Los valores pueden ser columnas de otra tabla.
 */
const descargaOf = (
  owner: Record<keyof Owner, string | SQLWrapper>,
  ref: Parameters<typeof isOfAnime>[2],
) =>
  and(
    eq(descarga.userId, owner.userId),
    eq(descarga.dispositivoId, owner.dispositivoId),
    isOfAnime({ sitio: descarga.animeSitio, slug: descarga.animeSlug }, owner.userId, ref),
  );

/** Las Descargas de un Dispositivo del Usuario de la sesión. */
export function descargasRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const findCola = prepareCola(db);

  routes.get(descargasPath, requireSession, async (c) =>
    c.json<AnimeEnCola[]>(await findCola(ownerOf(c))),
  );

  routes.get(animeDescargasPath(fichaParams), requireSession, async (c) =>
    c.json<DescargaRegistrada[]>(await findAnimeDescargas(db, ownerOf(c), readFichaRef(c))),
  );

  routes.get(animeEnDispositivosPath(fichaParams), requireSession, async (c) => {
    const { userId } = ownerOf(c);
    return c.json<AnimeEnDispositivo[]>(await findEnDispositivos(db, userId, readFichaRef(c)));
  });

  routes.post(descargasPath, requireSession, async (c) => {
    const owner = ownerOf(c);
    const report = await readBody(c, descargaReport);
    const isSaved = await saveDescarga(db, owner, report);
    if (!isSaved) throw new HTTPException(404);
    return c.body(null, 204);
  });

  routes.post(solicitudesPath, requireSession, async (c) => {
    const owner = ownerOf(c);
    const wanted = await readBody(c, solicitudBody);
    const isSaved = await saveSolicitud(db, owner, wanted);
    if (!isSaved) throw new HTTPException(409);
    return c.body(null, 204);
  });

  routes.post(faltanPath, requireSession, async (c) => {
    const owner = ownerOf(c);
    const ref = await readBody(c, faltanRequest);
    const isFollowed = await saveFaltan(db, owner, ref);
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
  ref: FichaRef,
): Promise<DescargaRegistrada[]> {
  const isCompleted = eq(descarga.result, "completed");
  // En un solo JSON, como los Episodios del Catálogo. Con `max`, SQLite toma lo demás de esa fila.
  const lasts = db
    .select({
      sitio: descarga.sitio,
      slug: descarga.slug,
      number: descarga.number,
      result: descarga.result,
      reason: descarga.reason,
      videoServer: descarga.videoServer,
      attempts: descarga.attempts,
      sizeBytes: descarga.sizeBytes,
      finishedAt: descarga.finishedAt,
      last: sql`max(${descarga.id})`.as("last"),
    })
    .from(descarga)
    .where(descargaOf(owner, ref))
    .groupBy(descarga.number, isCompleted)
    .as("lasts");
  const [found] = await db
    .select({
      descargas: sql<string>`json_group_array(json_object(
        'sitio', ${lasts.sitio}, 'slug', ${lasts.slug}, 'number', ${lasts.number}, 'result', ${lasts.result}, 'reason', ${lasts.reason},
        'videoServer', ${lasts.videoServer}, 'attempts', ${lasts.attempts}, 'sizeBytes', ${lasts.sizeBytes},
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

/** Lo que pasó con cada Episodio de un Anime en cada Dispositivo vinculado de un Usuario. */
async function findEnDispositivos(
  db: Db,
  userId: string,
  ref: FichaRef,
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
    .innerJoin(descarga, descargaOf(ofDispositivo, ref))
    .where(and(eq(dispositivo.userId, userId), isNull(dispositivo.unlinkedAt)))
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

/** La clave de una solicitud: hay una por Episodio y Dispositivo. */
const solicitudKey = [
  solicitud.userId,
  solicitud.dispositivoId,
  solicitud.sitio,
  solicitud.slug,
  solicitud.number,
];

/** Guarda lo que se pide a mano. Devuelve `false` si no se puede pedir después de lo que pasó antes. */
async function saveSolicitud(db: Db, owner: Owner, { kind, ...wanted }: Solicitud) {
  const [last] = await db
    .select({
      result: descarga.result,
      hadCompleted: sql<number>`max(${descarga.result} = 'completed') over ()`,
    })
    .from(descarga)
    .where(and(descargaOf(owner, wanted), eq(descarga.number, wanted.number)))
    .orderBy(desc(descarga.id))
    .limit(1);
  if (!canAsk[kind](last)) return false;
  const found = await findToDownload(db, owner, wanted);
  if (!found) return false;
  const requestedAt = new Date();
  await db
    .insert(solicitud)
    .values({ ...owner, ...wanted, ...found, requestedAt })
    .onConflictDoUpdate({ target: solicitudKey, set: { requestedAt } });
  return true;
}

/**
 * Pide los Episodios que le faltan de un Anime a un Dispositivo, en una sola escritura. Los que ya están
 * en la cola no se tocan. Devuelve `false` si el Usuario no lo sigue: no hay desde dónde contar.
 */
async function saveFaltan(db: Db, { userId, dispositivoId }: Owner, ref: FichaRef) {
  const [followed] = await db
    .select({ slug: seguimiento.slug })
    .from(seguimiento)
    .where(isSeguimientoOf(userId, ref));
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
          sitio: episodio.sitio,
          slug: episodio.slug,
          number: episodio.number,
          requestedAt: sql`${requestedAt.getTime()}`.as("requested_at"),
        })
        .from(dispositivo)
        .innerJoin(episodio, and(isOfAnime(episodio, userId, ref), isFirstFicha))
        .innerJoin(seguimiento, isSeguimiento)
        .leftJoin(solicitud, isSolicitud)
        .where(
          and(
            isLinked(userId, dispositivoId),
            gte(episodio.number, seguimiento.startEpisodio),
            eq(episodio.special, false),
            not(hadCompleted),
            // Si no descarga solo, sus comparaciones dan NULL, y `not` no lo contaría.
            sql`(${isPending}) is not true`,
          ),
        ),
    )
    .onConflictDoUpdate({ target: solicitudKey, set: { requestedAt } });
  return true;
}

/**
 * La Ficha de la que se puede descargar ese Episodio: la que se pide o, si no lo tiene, otra de su Anime.
 * `undefined` si no lo tiene ninguna, o si el Dispositivo ya no está vinculado.
 */
async function findToDownload(db: Db, owner: Owner, { number, ...ref }: Omit<Solicitud, "kind">) {
  const [found] = await db
    .select({ sitio: episodio.sitio, slug: episodio.slug })
    .from(dispositivo)
    .innerJoin(episodio, and(isOfAnime(episodio, owner.userId, ref), eq(episodio.number, number)))
    .where(isLinked(owner.userId, owner.dispositivoId))
    .orderBy(desc(sql`${isOfFicha(episodio, ref)}`), sitioOrder(episodio.sitio))
    .limit(1);
  return found;
}

/** Registra una Descarga que terminó. Devuelve `false` si no existe el Dispositivo o el Episodio. */
async function saveDescarga(db: Db, owner: Owner, { startedAt, ...report }: DescargaReport) {
  const { sitio, slug, number } = report;
  const found = await findToDownload(db, owner, { sitio, slug, number });
  if (!found) return false;
  // Bajó de una Ficha en la que todavía no se había visto, porque la lista que se leyó era la de otra de su
  // Anime: si bajó, ahí está.
  if (!isSameFicha(found, report))
    await insertEpisodios(db, { sitio, slug }, [{ number }], new Date());
  const started = new Date(startedAt);
  const delAnime = (await findAnimeAt(db, owner.userId, report, started)) ?? report;
  await db
    .insert(descarga)
    .values({
      ...owner,
      ...report,
      ...{ animeSitio: delAnime.sitio, animeSlug: delAnime.slug },
      startedAt: started,
      finishedAt: new Date(),
    })
    .onConflictDoNothing();
  return true;
}

/**
 * Una Ficha del Anime del que era esa cuando empezó una Descarga, si el Usuario la quitó de él después: el
 * Dispositivo pudo tardar en contarla.
 */
async function findAnimeAt(db: Db, userId: string, ref: FichaRef, at: Date) {
  const { sitio, slug, otroSitio, otroSlug, removedAt } = fichaAnterior;
  const [found] = await db
    .select({ sitio, slug })
    .from(fichaAnterior)
    .where(
      and(
        eq(fichaAnterior.userId, userId),
        isOfFicha({ sitio: otroSitio, slug: otroSlug }, ref),
        gte(removedAt, at),
      ),
    )
    .orderBy(asc(removedAt))
    .limit(1);
  return found;
}

/** El Seguimiento del Anime de un Episodio, del Usuario de un Dispositivo. */
const isSeguimiento = isSeguimientoOf(dispositivo.userId, episodio);

const otraSolicitud = alias(solicitud, "otra_solicitud");
/** Lo último que se pidió a mano de un Episodio en un Dispositivo, desde cualquier Ficha de su Anime. */
const isSolicitud = sql`${solicitud}.rowid = (
  select ${otraSolicitud}.rowid from ${solicitud} as ${otraSolicitud}
  where ${and(
    eq(otraSolicitud.userId, dispositivo.userId),
    eq(otraSolicitud.dispositivoId, dispositivo.id),
    isOfAnime(otraSolicitud, dispositivo.userId, episodio),
    eq(otraSolicitud.number, episodio.number),
  )}
  order by ${otraSolicitud.requestedAt} desc limit 1
)`;

const otroEpisodio = alias(episodio, "mismo_episodio");
/** Un Episodio que está en varias Fichas de su Anime cuenta una vez: en la del primer Sitio. */
const isFirstFicha = sql`not exists (
  select 1 from ${episodio} as ${otroEpisodio}
  where ${and(isOfAnime(otroEpisodio, dispositivo.userId, episodio), eq(otroEpisodio.number, episodio.number))}
    and ${sitioOrder(otroEpisodio.sitio)} < ${sitioOrder(episodio.sitio)}
)`;

/**
 * Cuándo se publicó un Episodio de un Anime: la fecha más antigua entre sus Fichas. Vale 0 si en alguna ya
 * estaba, sin saberse desde cuándo.
 */
const publishedAtOf = (userId: SQLWrapper, { sitio, slug, number }: typeof episodio) =>
  sql`(select min(coalesce(${otroEpisodio.publishedAt}, 0)) from ${episodio} as ${otroEpisodio}
    where ${and(isOfAnime(otroEpisodio, userId, { sitio, slug }), eq(otroEpisodio.number, number))})`;

/**
 * Qué es de un Episodio en un Dispositivo. Son condiciones para una consulta que una a los dos con su
 * Seguimiento y su solicitud.
 */
function colaConditions(db: Db) {
  const revisedAt = db.select({ at: revision.lastCompletedAt }).from(revision);
  const ofEpisodio = and(
    descargaOf({ userId: dispositivo.userId, dispositivoId: dispositivo.id }, episodio),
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
        // Una fallida solo cuenta hasta que se complete una Revisión, si el Usuario sigue el Anime.
        or(
          inArray(descarga.result, ["completed", "cancelled"]),
          // Si no, se pidió a mano: volvería, y avisaría, tras cada Revisión y sin fin.
          isNull(seguimiento.slug),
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
      gt(seguimiento.createdAt, dispositivo.downloadsSince),
      gt(detectedAtOf(dispositivo.userId, episodio), dispositivo.downloadsSince),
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
 * pidió a mano. Hay una fila por Ficha: uno muy largo son más de mil Episodios.
 */
function prepareCola(db: Db) {
  const userId = sql.placeholder("userId");
  const dispositivoId = sql.placeholder("dispositivoId");
  const { hadCompleted, isPending } = colaConditions(db);
  /** Lo publicado después todavía espera. */
  const graceStart = sql.placeholder("graceStart");
  const followed = db
    .select({ sitio: seguimiento.sitio, slug: seguimiento.slug })
    .from(seguimiento)
    .where(eq(seguimiento.userId, userId));
  const requested = db
    .select({ sitio: solicitud.sitio, slug: solicitud.slug })
    .from(solicitud)
    .where(and(eq(solicitud.userId, userId), eq(solicitud.dispositivoId, dispositivoId)));
  const principal = alias(ficha, "principal");
  const cola = db
    .select({
      sitio: ficha.sitio,
      slug: ficha.slug,
      fichas: fichasJson(userId, ficha),
      anteriores: anterioresJson(userId, ficha),
      title: principal.title,
      startEpisodio: seguimiento.startEpisodio,
      episodios: sql<string>`json_group_array(json_object(
        'number', ${episodio.number}, 'isAgain', ${hadCompleted},
        'isRequested', ${solicitud.requestedAt} is not null,
        'publishedAt', case when ${solicitud.requestedAt} is null and ${episodio.publishedAt} > ${graceStart}
          then ${publishedAtOf(dispositivo.userId, episodio)} end
      ))`,
    })
    .from(dispositivo)
    // Sin esto recorrería todo el Catálogo.
    .innerJoin(
      ficha,
      or(isOfAnyAnime(ficha, userId, followed), isOfAnyAnime(ficha, userId, requested)),
    )
    .innerJoin(principal, isPrincipalOf(principal, userId, ficha))
    .innerJoin(episodio, and(isOfFicha(episodio, ficha), isFirstFicha))
    .leftJoin(seguimiento, isSeguimiento)
    .leftJoin(solicitud, isSolicitud)
    .where(and(isLinked(userId, dispositivoId), isPending))
    .groupBy(ficha.sitio, ficha.slug)
    .orderBy(asc(principal.slug), asc(principal.sitio), sitioOrder(ficha.sitio))
    .prepare();

  return async (owner: Owner): Promise<AnimeEnCola[]> => {
    const graceStart = Date.now() - episodioGraceMs;
    return (await cola.all({ ...owner, graceStart })).map((row) => toAnimeEnCola(row, graceStart));
  };
}

/** SQLite no tiene booleanos: son 0 o 1. */
interface EpisodioRow {
  number: number;
  isAgain: number;
  isRequested: number;
  publishedAt: number | null;
}

function toAnimeEnCola(
  {
    fichas,
    anteriores,
    episodios,
    ...row
  }: Pick<AnimeEnCola, "sitio" | "slug" | "title"> & {
    startEpisodio: number | null;
    fichas: string;
    anteriores: string;
    episodios: string;
  },
  graceStart: number,
): AnimeEnCola {
  return {
    ...row,
    fichas: readFichas(fichas),
    anteriores: readAnteriores(anteriores),
    episodios: (JSON.parse(episodios) as EpisodioRow[])
      .sort((a, b) => a.number - b.number)
      .map(({ number, isAgain, isRequested, publishedAt }) => ({
        number,
        isAgain: isAgain === 1,
        isRequested: isRequested === 1,
        readyAt:
          publishedAt !== null && publishedAt > graceStart
            ? new Date(publishedAt + episodioGraceMs).toISOString()
            : null,
      })),
  };
}
