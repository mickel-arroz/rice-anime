import {
  type Episodio,
  type EpisodioUpload,
  type ExpectedEpisodio,
  episodioUrl,
  type Ficha,
  type FichaRef,
  type FichaUpload,
  fichaPath,
  fichaRef,
  fichaUpload,
  type ListedEpisodios,
  maxUploadBytes,
  sitioId,
} from "@rice-anime/shared";
import { and, isNull, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { detectedAtOf } from "./anime.ts";
import { readBody } from "./body.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfFicha } from "./db/de-ficha.ts";
import { animeNuevo, episodio, ficha } from "./db/schema.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { bumpVistosWith } from "./version-de-vistos.ts";

export const uploadLimit = bodyLimit({ maxSize: maxUploadBytes });

/** Cómo se escribe una Ficha en una ruta de Hono. */
export const fichaParams = { sitio: ":sitio", slug: ":slug" };

export function catalogoRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const path = fichaPath(fichaParams);
  const findFicha = prepareFicha(db);

  routes.get(path, requireSession, async (c) => {
    const ref = readFichaRef(c);
    const isOculta = c.var.vista.ocultos.includes(ref.sitio);
    const found = isOculta ? null : await findFicha(c.var.user.id, ref);
    if (!found) throw new HTTPException(404);
    return c.json<Ficha>(found);
  });

  routes.put(path, requireSession, uploadLimit, async (c) => {
    const { ref, upload } = await readFichaUpload(c);
    await saveFicha(db, ref, upload);
    return c.body(null, 204);
  });

  return routes;
}

/** La Ficha de la ruta. Responde 400 si ese Sitio no existe, o si el slug no tiene su forma. */
export function readFichaRef(c: Context) {
  const ref = fichaRef.safeParse(c.req.param());
  if (!ref.success) throw new HTTPException(400);
  return ref.data;
}

/** El Sitio de la ruta en el que se busca o se elige la Ficha de un Anime (`:otro`). Responde 400 si no existe. */
export function readOtroSitio(c: Context) {
  const sitio = sitioId.safeParse(c.req.param("otro"));
  if (!sitio.success) throw new HTTPException(400);
  return sitio.data;
}

/** Lo que trae la petición de una Ficha leída en su Sitio. Responde 400 si no es válido. */
export async function readFichaUpload(c: Context) {
  const ref = readFichaRef(c);
  return { ref, upload: await readBody(c, fichaUpload(ref.sitio)) };
}

/** No se conoce ningún Episodio de esa Ficha. */
export const hasNoEpisodios = (ref: FichaRef | FichaColumns) =>
  sql`not exists (select 1 from ${episodio} where ${isOfFicha(episodio, ref)})`;

/**
 * Si es de un Anime nuevo, anota que se vio sin Episodios: contará desde que se detecte el primero. Con alguno
 * que ya se le conozca no se vio sin ellos: es la lista, que todavía no lo trae.
 */
const markEmpty = (db: Db, ref: FichaRef, now: Date) =>
  db
    .update(animeNuevo)
    .set({ emptyAt: now })
    .where(and(isOfFicha(animeNuevo, ref), isNull(animeNuevo.emptyAt), hasNoEpisodios(ref)));

/** Guarda lo leído de una Ficha, o una parte. `isRevision`: lo leyó la Revisión en curso. */
export async function saveFicha(
  db: Db,
  ref: FichaRef,
  { episodios, listed, expected, ...metadata }: FichaUpload,
  { isRevision = false } = {},
) {
  const now = new Date();
  const [before] = await db
    .select({
      ...{ listedLast: ficha.listedLast, title: ficha.title },
      ...{ tipo: ficha.tipo, estado: ficha.estado, imageUrl: ficha.imageUrl },
    })
    .from(ficha)
    .where(isOfFicha(ficha, ref));
  /** Los que van después de la lista que ya se conocía. De una que nunca se leyó no se sabe cuáles son. */
  const isNew = (number: number) => number > (before?.listedLast ?? Number.POSITIVE_INFINITY);
  const vistos = episodios.map(({ number, publishedAt }) => ({
    number,
    publishedAt: publishedAt ?? (isNew(number) ? now.toISOString() : undefined),
  }));
  // Solo la última parte la trae: hasta entonces, la lista no está completa.
  const completed = listed && {
    listedCount: listed.count,
    listedLast: listed.last,
    ...(isRevision && { revisedAt: now }),
  };
  const next = expected !== undefined && {
    expectedNumber: expected?.number ?? null,
    expectedAt: expected && new Date(expected.at),
  };
  /** Cambia algo que se ve de ella en "Vistos". */
  const isChanged =
    before !== undefined &&
    ((metadata.imageUrl !== null && metadata.imageUrl !== before.imageUrl) ||
      (["title", "tipo", "estado"] as const).some(
        (name) => metadata[name] !== undefined && metadata[name] !== before[name],
      ));
  // En una sola transacción: nunca queda una Ficha a medias por un fallo.
  await db.batch([
    db
      .insert(ficha)
      .values({ ...ref, ...metadata, ...completed, ...next, updatedAt: now })
      .onConflictDoUpdate({
        target: [ficha.sitio, ficha.slug],
        set: {
          ...metadata,
          // La imagen o la descripción que esta lectura no trajo no borra la guardada.
          imageUrl: sql`coalesce(excluded.image_url, ${ficha.imageUrl})`,
          description: sql`coalesce(excluded.description, ${ficha.description})`,
          ...completed,
          ...next,
          updatedAt: now,
        },
      }),
    insertEpisodios(db, ref, vistos, now),
    ...(listed?.count === 0 ? [markEmpty(db, ref, now)] : []),
    ...(isChanged ? [bumpVistosWith(db, [ref])] : []),
  ]);
}

/** La lista de su Sitio como va en el contrato. */
export const listedFrom = (
  row: Pick<typeof ficha.$inferSelect, "listedCount" | "listedLast">,
): ListedEpisodios | null =>
  row.listedCount === null ? null : { count: row.listedCount, last: row.listedLast };

/** El siguiente Episodio que se espera, como va en el contrato. */
export const expectedFrom = (
  row: Pick<typeof ficha.$inferSelect, "expectedNumber" | "expectedAt">,
): ExpectedEpisodio | null =>
  row.expectedNumber === null || row.expectedAt === null
    ? null
    : { number: row.expectedNumber, at: row.expectedAt.toISOString() };

/** Como va en la base. Nunca después de ahora: el reloj de un Sitio puede ir adelantado. */
export const publishedMs = (publishedAt: string | undefined, now: Date) =>
  publishedAt === undefined ? null : Math.min(Date.parse(publishedAt), now.getTime());

/**
 * Los Episodios van y vienen de la base como un solo JSON, no como un parámetro o una fila por
 * dato: SQLite limita los parámetros, y el plan gratuito de Workers da 10 ms de CPU por petición.
 * El Episodio que ya estaba no se toca: conserva su primera detección, y cuándo se publicó.
 */
export const insertEpisodios = (db: Db, ref: FichaRef, episodios: EpisodioUpload[], now: Date) => {
  const rows = episodios.map(({ number, publishedAt }) => ({
    number,
    url: episodioUrl(ref, number),
    publishedAt: publishedMs(publishedAt, now),
  }));
  return db
    .insert(episodio)
    .select(
      // Las columnas, en el orden de la tabla. `where true` separa el `on` de `on conflict`.
      sql`select ${ref.sitio}, ${ref.slug}, value ->> 'number', value ->> 'url', ${now.getTime()},
          value ->> 'publishedAt'
        from json_each(${JSON.stringify(rows)}) where true`,
    )
    .onConflictDoNothing();
};

/** Prepara una Ficha, con cada Episodio detectado cuando lo tuvo cualquiera de las del Anime de ese Usuario. */
function prepareFicha(db: Db) {
  const userId = sql.placeholder("userId");
  const wanted = { sitio: sql.placeholder("sitio"), slug: sql.placeholder("slug") };
  const find = db
    .select({
      title: ficha.title,
      imageUrl: ficha.imageUrl,
      description: ficha.description,
      tipo: ficha.tipo,
      estado: ficha.estado,
      updatedAt: ficha.updatedAt,
      listedCount: ficha.listedCount,
      listedLast: ficha.listedLast,
      expectedNumber: ficha.expectedNumber,
      expectedAt: ficha.expectedAt,
      episodios: sql<string>`(
        select json_group_array(json_array(number, ${detectedAtOf(userId, episodio, wanted)}))
        from ${episodio} where ${isOfFicha(episodio, wanted)}
      )`,
    })
    .from(ficha)
    .where(isOfFicha(ficha, wanted))
    .prepare();

  return async (userId: string, ref: FichaRef): Promise<Ficha | null> => {
    const [found] = await find.all({ ...ref, userId });
    return found ? toFicha(ref, found) : null;
  };
}

type FichaRow = Pick<
  typeof ficha.$inferSelect,
  | "title"
  | "imageUrl"
  | "description"
  | "tipo"
  | "estado"
  | "updatedAt"
  | "listedCount"
  | "listedLast"
  | "expectedNumber"
  | "expectedAt"
> & { episodios: string };

function toFicha(ref: FichaRef, found: FichaRow): Ficha {
  const { title, imageUrl, description } = found;
  return {
    ...ref,
    title,
    imageUrl,
    description,
    tipo: found.tipo ?? undefined,
    estado: found.estado ?? undefined,
    listed: listedFrom(found),
    expected: expectedFrom(found),
    updatedAt: found.updatedAt.toISOString(),
    episodios: readEpisodios(found.episodios),
  };
}

/** Los de un JSON de `[número, cuándo se detectó]`, de menor a mayor. */
export const readEpisodios = (json: string): Episodio[] =>
  (JSON.parse(json) as [number, number][])
    .sort(([a], [b]) => a - b)
    .map(([number, detectedAt]) => ({ number, detectedAt: new Date(detectedAt).toISOString() }));
