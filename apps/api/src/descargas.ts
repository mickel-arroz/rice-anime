import {
  type AnimeEnCola,
  type AnimeEnDispositivo,
  animeDescargasPath,
  animeEnDispositivosPath,
  type DescargaRegistrada,
  type DescargaReport,
  type DescargaReportsResult,
  descargaReport,
  descargaReports,
  descargasPath,
  descargasTerminadasPath,
  episodioGraceMs,
  episodioUrl,
  type FichaRef,
  faltanPath,
  faltanRequest,
  type Solicitud,
  type SolicitudKind,
  type SueltosRequest,
  solicitud as solicitudBody,
  solicitudesPath,
  sueltosPath,
  sueltosRequest,
} from "@rice-anime/shared";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  not,
  notExists,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { alias, type SQLiteTable } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  type AnyUsuario,
  anterioresJson,
  detectedAtOf,
  fichasJson,
  isOfAnime,
  isOfAnyAnime,
  isPrincipalOf,
  isSeguimientoOf,
  isVisible,
  isVisibleOfAnime,
  publishedAtOf,
  readAnteriores,
  readFichas,
  sitioOrder,
} from "./anime.ts";
import { readBody } from "./body.ts";
import { fichaParams, readFichaRef, uploadLimit } from "./catalogo.ts";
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
import { type Activos, apagadasOf, isConocido, porVista, type Vista, visibles } from "./vista.ts";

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
export function descargasRoutes({ db, activos, vistas, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const findCola = porVista(vistas, (vista) => prepareCola(db, vista));

  routes.get(descargasPath, requireSession, async (c) =>
    c.json<AnimeEnCola[]>(await findCola(c.var.vista)(ownerOf(c))),
  );

  routes.get(animeDescargasPath(fichaParams), requireSession, async (c) =>
    c.json<DescargaRegistrada[]>(
      await findAnimeDescargas(db, c.var.vista, ownerOf(c), readFichaRef(c)),
    ),
  );

  routes.get(animeEnDispositivosPath(fichaParams), requireSession, async (c) => {
    const { userId } = ownerOf(c);
    return c.json<AnimeEnDispositivo[]>(await findEnDispositivos(db, userId, readFichaRef(c)));
  });

  routes.post(descargasPath, requireSession, async (c) => {
    const owner = ownerOf(c);
    const report = await readBody(c, descargaReport);
    const { unknown } = await saveDescargas(db, activos, owner, [report]);
    if (unknown.length > 0) throw new HTTPException(404);
    return c.body(null, 204);
  });

  routes.post(descargasTerminadasPath, requireSession, uploadLimit, async (c) => {
    const owner = ownerOf(c);
    const reports = await readBody(c, descargaReports);
    return c.json<DescargaReportsResult>(await saveDescargas(db, activos, owner, reports));
  });

  routes.post(solicitudesPath, requireSession, async (c) => {
    const owner = ownerOf(c);
    const wanted = await readBody(c, solicitudBody);
    const isSaved = await saveSolicitud(db, c.var.vista, owner, wanted);
    if (!isSaved) throw new HTTPException(409);
    return c.body(null, 204);
  });

  routes.post(faltanPath, requireSession, async (c) => {
    const owner = ownerOf(c);
    const ref = await readBody(c, faltanRequest);
    const isFollowed = await saveFaltan(db, activos, owner, ref);
    if (!isFollowed) throw new HTTPException(409);
    return c.body(null, 204);
  });

  routes.post(sueltosPath, requireSession, uploadLimit, async (c) => {
    const owner = ownerOf(c);
    const problem = await saveSueltos(db, activos, owner, await readBody(c, sueltosRequest));
    if (problem) throw new HTTPException(problem);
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
  vista: Vista,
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
    .where(and(descargaOf(owner, ref), isConocido(vista, descarga.sitio)))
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
async function saveSolicitud(db: Db, vista: Vista, owner: Owner, { kind, ...wanted }: Solicitud) {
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
  const found = await findToDownload(db, vista, owner, wanted);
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
async function saveFaltan(db: Db, activos: Activos, owner: Owner, ref: FichaRef) {
  const [[followed]] = await db.batch([
    db
      .select({ slug: seguimiento.slug })
      .from(seguimiento)
      .where(isSeguimientoOf(activos, owner.userId, ref)),
    // Sin Seguimiento no guarda ninguno.
    insertSolicitudes(
      db,
      activos,
      owner.userId,
      ref,
      isLinked(owner.userId, owner.dispositivoId),
      ({ hadCompleted, isPending }) =>
        and(
          gte(episodio.number, seguimiento.startEpisodio),
          eq(episodio.special, false),
          not(hadCompleted),
          isNotEnCola(isPending),
        ),
    ),
  ]);
  return followed !== undefined;
}

/** Pide Episodios sueltos de un Anime, lo siga o no. Devuelve el error de la respuesta, si no se puede. */
async function saveSueltos(
  db: Db,
  activos: Activos,
  owner: Owner,
  { numbers, ...ref }: SueltosRequest,
) {
  // En un solo JSON, como los Episodios del Catálogo: pueden ser más de mil.
  const isWanted = sql`${episodio.number} in (select value from json_each(${JSON.stringify(numbers)}))`;
  const isSuyo = isLinked(owner.userId, owner.dispositivoId);
  const [[found]] = await db.batch([
    db
      .select({ dispositivoId: dispositivo.id })
      .from(ficha)
      .leftJoin(dispositivo, isSuyo)
      .where(isOfFicha(ficha, ref)),
    insertSolicitudes(db, activos, owner.userId, ref, isSuyo, ({ isPending }) =>
      and(isWanted, isNotEnCola(isPending)),
    ),
  ]);
  if (!found) return 404;
  return found.dispositivoId === null ? 409 : null;
}

/**
 * Al dejar de seguir un Anime, deja en la cola de cada Dispositivo vinculado lo que ya está en ella: sus Episodios
 * atrasados pasan a ser Solicitudes. Va antes de quitar el Seguimiento, en la misma escritura, y no hace nada si
 * no se cumple `isWanted`.
 */
export const keepCola = (db: Db, activos: Activos, userId: string, ref: FichaRef, isWanted: SQL) =>
  insertSolicitudes(
    db,
    activos,
    userId,
    ref,
    and(eq(dispositivo.userId, userId), isNull(dispositivo.unlinkedAt), isWanted),
    ({ isPending, hasFinished }) =>
      and(
        canBePending(db, userId),
        isPending,
        // Una Solicitud que no ha terminado ninguna vez sigue como está. Si falló y volvió con una Revisión, sin el
        // Seguimiento saldría de la cola.
        or(isNull(solicitud.requestedAt), hasFinished),
      ),
  );

/** Si no descarga solo, sus comparaciones dan NULL, y `not` no lo contaría. */
const isNotEnCola = (isPending: SQL | undefined) => sql`(${isPending}) is not true`;

/** Pide los Episodios de un Anime que cumplen `which` a los Dispositivos que cumplen `where`, en una sola escritura. */
function insertSolicitudes(
  db: Db,
  activos: Activos,
  userId: string,
  ref: FichaRef,
  where: SQL | undefined,
  which: (conditions: ReturnType<typeof colaConditions>) => SQL | undefined,
) {
  const conditions = colaConditions(db);
  const requestedAt = new Date();
  return db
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
        // El de la Ficha que se pide, que es el mismo para todos, y no uno por Episodio.
        .leftJoin(seguimiento, isSeguimientoOf(activos, userId, ref))
        .innerJoin(episodio, and(isOfAnime(episodio, userId, ref), isFirstFicha(activos)))
        .leftJoin(solicitud, isSolicitud)
        .where(and(where, which(conditions))),
    )
    .onConflictDoUpdate({ target: solicitudKey, set: { requestedAt } });
}

/**
 * La Ficha de la que se puede descargar ese Episodio: la que se pide o, si no lo tiene, otra de su Anime.
 * `undefined` si no lo tiene ninguna de las que ve la app, que son las que entran en la cola, o si el Dispositivo ya no está vinculado.
 */
async function findToDownload(
  db: Db,
  vista: Vista,
  owner: Owner,
  { number, ...ref }: Omit<Solicitud, "kind">,
) {
  const [found] = await db
    .select({ sitio: episodio.sitio, slug: episodio.slug })
    .from(dispositivo)
    .innerJoin(
      episodio,
      and(isVisibleOfAnime(vista, episodio, owner.userId, ref), eq(episodio.number, number)),
    )
    .where(isLinked(owner.userId, owner.dispositivoId))
    .orderBy(desc(sql`${isOfFicha(episodio, ref)}`), sitioOrder(vista.activos, episodio.sitio))
    .limit(1);
  return found;
}

const otroEpisodio = alias(episodio, "mismo_episodio");
const otraAnterior = alias(fichaAnterior, "otra_anterior");

/** Lo que va en cada columna de una tabla, en su orden: es el que espera un `insert … select` de Drizzle. */
const valuesOf = <T extends SQLiteTable>(
  table: T,
  values: Record<keyof T["$inferInsert"], SQLWrapper>,
) =>
  sql.join(
    Object.entries(getTableColumns(table))
      .filter(([, column]) => !column.generated)
      .map(([name]) => sql`${values[name as keyof typeof values]}`),
    sql`, `,
  );

/**
 * Registra Descargas que terminaron, en su orden. No registra la de un Episodio que no está en ninguna Ficha de
 * su Anime, ni ninguna si no existe el Dispositivo.
 */
async function saveDescargas(
  db: Db,
  activos: Activos,
  { userId, dispositivoId }: Owner,
  reports: DescargaReport[],
): Promise<DescargaReportsResult> {
  const now = Date.now();
  // En un solo JSON, como los Episodios del Catálogo: pueden ser cientos.
  const rows = reports.map(({ startedAt, ...report }) => ({
    ...report,
    startedAt: Date.parse(startedAt),
    url: episodioUrl(report, report.number),
  }));
  const reportsTable = sql`json_each(${JSON.stringify(rows)}) as report`;
  const fieldOf = (name: keyof (typeof rows)[number]) =>
    sql`(report.value ->> ${sql.raw(`'${name}'`)})`;
  const ref = { sitio: fieldOf("sitio"), slug: fieldOf("slug") };
  const number = fieldOf("number");
  const isKnown = exists(
    db
      .select({ number: episodio.number })
      .from(dispositivo)
      .innerJoin(episodio, and(isOfAnime(episodio, userId, ref), eq(episodio.number, number)))
      .where(isLinked(userId, dispositivoId)),
  );
  /** Un video que ya estaba en el disco no salió de ninguna Ficha: es de la que tenga ese Episodio. */
  const isFromFicha = sql`${fieldOf("reason")} is not 'already-on-disk'`;
  /** El de su Ficha o, si no lo tiene, el de la primera de su Anime que lo tenga. */
  const isSuEpisodio = sql`${episodio}.rowid = coalesce(
    (
      select ${otroEpisodio}.rowid from ${episodio} as ${otroEpisodio}
      where ${and(isOfFicha(otroEpisodio, ref), eq(otroEpisodio.number, number))}
    ),
    (
      select ${otroEpisodio}.rowid from ${episodio} as ${otroEpisodio}
      where ${and(isOfAnime(otroEpisodio, userId, ref), eq(otroEpisodio.number, number))}
      order by ${sitioOrder(activos, otroEpisodio.sitio)} limit 1
    )
  )`;
  /**
   * La Ficha era de otro Anime cuando empezó, y el Usuario la quitó de él después: el Dispositivo pudo tardar en
   * contarla.
   */
  const isQuitadaDespues = sql`${fichaAnterior}.rowid = (
    select ${otraAnterior}.rowid from ${fichaAnterior} as ${otraAnterior}
    where ${and(
      eq(otraAnterior.userId, userId),
      isOfFicha({ sitio: otraAnterior.otroSitio, slug: otraAnterior.otroSlug }, ref),
      sql`${otraAnterior.removedAt} >= ${fieldOf("startedAt")}`,
    )}
    order by ${otraAnterior.removedAt} limit 1
  )`;
  const [unknown] = await db.batch([
    db.select({ index: sql<number>`report.key` }).from(reportsTable).where(not(isKnown)),
    // Bajó de una Ficha en la que todavía no se había visto, porque la lista que se leyó era la de otra de su
    // Anime: si bajó, ahí está.
    db
      .insert(episodio)
      .select(
        sql`select ${valuesOf(episodio, {
          ...ref,
          number,
          url: fieldOf("url"),
          detectedAt: sql`${now}`,
          publishedAt: sql`null`,
        })} from ${reportsTable} where ${isKnown} and ${isFromFicha}`,
      )
      .onConflictDoNothing(),
    db
      .insert(descarga)
      .select(
        db
          .select({
            id: sql`null`.as("id"),
            userId: dispositivo.userId,
            dispositivoId: dispositivo.id,
            sitio: episodio.sitio,
            slug: episodio.slug,
            animeSitio: sql`coalesce(${fichaAnterior.sitio}, ${ref.sitio})`.as("anime_sitio"),
            animeSlug: sql`coalesce(${fichaAnterior.slug}, ${ref.slug})`.as("anime_slug"),
            number: episodio.number,
            result: fieldOf("result").as("result"),
            reason: fieldOf("reason").as("reason"),
            videoServer: fieldOf("videoServer").as("video_server"),
            attempts: fieldOf("attempts").as("attempts"),
            sizeBytes: fieldOf("sizeBytes").as("size_bytes"),
            startedAt: fieldOf("startedAt").as("started_at"),
            finishedAt: sql`${now}`.as("finished_at"),
          })
          .from(reportsTable)
          .innerJoin(dispositivo, isLinked(userId, dispositivoId))
          .innerJoin(episodio, isSuEpisodio)
          .leftJoin(fichaAnterior, isQuitadaDespues)
          .orderBy(sql`report.key`),
      )
      .onConflictDoNothing(),
  ]);
  return { unknown: unknown.map(({ index }) => index) };
}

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

/** Un Episodio que está en varias Fichas de su Anime cuenta una vez: en la del primer Sitio. */
const isFirstFicha = (activos: Activos, isOfSuAnime = isOfAnime) => sql`not exists (
  select 1 from ${episodio} as ${otroEpisodio}
  where ${and(isOfSuAnime(otroEpisodio, dispositivo.userId, episodio), eq(otroEpisodio.number, episodio.number))}
    and ${sitioOrder(activos, otroEpisodio.sitio)} < ${sitioOrder(activos, episodio.sitio)}
)`;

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
  /** Una solicitud posterior la deja atrás. */
  const isAfterSolicitud = or(
    isNull(solicitud.requestedAt),
    gte(descarga.finishedAt, solicitud.requestedAt),
  );
  /** Una que ya terminó, y por la que ese Episodio no toca. */
  const isFinished = db
    .select({ id: descarga.id })
    .from(descarga)
    .where(
      and(
        ofEpisodio,
        isAfterSolicitud,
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
      gt(detectedAtOf(dispositivo.userId, episodio, episodio), dispositivo.downloadsSince),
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
    /** Terminó alguna, como fuera, desde que se pidió a mano. */
    hasFinished: exists(
      db.select({ id: descarga.id }).from(descarga).where(and(ofEpisodio, isAfterSolicitud)),
    ),
    /** Está en la cola. */
    isPending: and(or(isFollowed, isNotNull(solicitud.requestedAt)), notExists(isFinished)),
  };
}

/**
 * Lo que se ve de `isPending` sin buscar nada más: ni es atrasado, ni se pidió ninguno con ese número. Descarta antes
 * casi todos los de uno muy largo que ya está al día. El Seguimiento tiene que ir antes que el Episodio.
 */
const canBePending = (db: Db, userId: AnyUsuario) =>
  or(
    and(
      gte(episodio.number, seguimiento.startEpisodio),
      or(
        gt(seguimiento.createdAt, dispositivo.downloadsSince),
        gt(episodio.detectedAt, dispositivo.downloadsSince),
      ),
    ),
    inArray(
      episodio.number,
      db.select({ number: solicitud.number }).from(solicitud).where(eq(solicitud.userId, userId)),
    ),
  );

/**
 * Las Descargas que le tocan a un Dispositivo: sus Episodios atrasados, si descarga solo, y lo que se
 * pidió a mano. Hay una fila por Ficha: uno muy largo son más de mil Episodios.
 */
function prepareCola(db: Db, vista: Vista) {
  const { activos } = vista;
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
    .innerJoin(principal, isPrincipalOf(vista, principal, userId, ficha))
    // Una vez por Ficha, y no por Episodio.
    .leftJoin(seguimiento, isSeguimientoOf(activos, dispositivo.userId, ficha))
    .innerJoin(
      episodio,
      and(
        isOfFicha(episodio, ficha),
        canBePending(db, userId),
        // Un Episodio que también está en una que la app no ve sale por la suya.
        isFirstFicha(activos, (...one) => isVisibleOfAnime(vista, ...one)),
      ),
    )
    .leftJoin(solicitud, isSolicitud)
    .where(and(isLinked(userId, dispositivoId), isVisible(vista, ficha, userId), isPending))
    .groupBy(ficha.sitio, ficha.slug)
    .orderBy(asc(principal.slug), asc(principal.sitio), sitioOrder(activos, ficha.sitio))
    .prepare();

  return async (owner: Owner): Promise<AnimeEnCola[]> => {
    const graceStart = Date.now() - episodioGraceMs;
    return (await cola.all({ ...owner, graceStart })).map((row) =>
      toAnimeEnCola(vista, row, graceStart),
    );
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
  vista: Vista,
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
  const todas = readFichas(vista.activos, fichas);
  return {
    ...row,
    fichas: visibles(vista, todas),
    apagadas: apagadasOf(vista, todas),
    anteriores: readAnteriores(vista, anteriores),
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
