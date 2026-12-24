import {
  type Anime,
  type AnimeUpload,
  animePath,
  animeSlug,
  animeUpload,
  type EpisodioUpload,
  episodiosBelongTo,
  type ListedEpisodios,
} from "@rice-anime/shared";
import { eq, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import type { Db } from "./db/db.ts";
import { anime, episodio } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/** De sobra para una parte llena de Episodios con URLs largas, o para los Últimos agregados. */
export const uploadLimit = bodyLimit({ maxSize: 256 * 1024 });

export function catalogoRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const path = animePath(":slug");

  routes.get(path, requireSession({ db, auth }), async (c) => {
    const found = await findAnime(db, readSlug(c.req.param("slug")));
    if (!found) throw new HTTPException(404);
    return c.json<Anime>(found);
  });

  routes.put(path, requireSession({ db, auth }), uploadLimit, async (c) => {
    const { slug, upload } = await readAnimeUpload(c);
    await saveAnime(db, slug, upload);
    return c.body(null, 204);
  });

  return routes;
}

/** El slug de la ruta. Responde 400 si no tiene su forma. */
export function readSlug(param: string | undefined) {
  const slug = animeSlug.safeParse(param);
  if (!slug.success) throw new HTTPException(400);
  return slug.data;
}

/** Lo que trae la petición de un Anime leído en jkanime. Responde 400 si no es válido. */
export async function readAnimeUpload(c: Context) {
  const slug = readSlug(c.req.param("slug"));
  const body = animeUpload.safeParse(await c.req.json().catch(() => undefined));
  if (!body.success || !episodiosBelongTo(slug, body.data.episodios)) throw new HTTPException(400);
  return { slug, upload: body.data };
}

/** Guarda lo leído de un Anime, o una parte. `isRevision`: lo leyó la Revisión en curso. */
export async function saveAnime(
  db: Db,
  slug: string,
  { episodios, listed, ...metadata }: AnimeUpload,
  { isRevision = false } = {},
) {
  const now = new Date();
  // Solo la última parte la trae: hasta entonces, la lista no está completa.
  const completed = listed && {
    listedCount: listed.count,
    listedLast: listed.last,
    ...(isRevision && { revisedAt: now }),
  };
  // En una sola transacción: nunca queda un Anime a medias por un fallo.
  await db.batch([
    db
      .insert(anime)
      .values({ slug, ...metadata, ...completed, updatedAt: now })
      .onConflictDoUpdate({
        target: anime.slug,
        set: {
          title: metadata.title,
          // Lo que esta lectura no trajo no borra lo guardado.
          imageUrl: sql`coalesce(excluded.image_url, ${anime.imageUrl})`,
          description: sql`coalesce(excluded.description, ${anime.description})`,
          ...completed,
          updatedAt: now,
        },
      }),
    upsertEpisodios(db, slug, episodios, now),
  ]);
}

/** La lista de jkanime como va en el contrato. */
export const listedFrom = (
  row: Pick<typeof anime.$inferSelect, "listedCount" | "listedLast">,
): ListedEpisodios | null =>
  row.listedCount === null ? null : { count: row.listedCount, last: row.listedLast };

/**
 * Los Episodios van y vienen de la base como un solo JSON, no como un parámetro o una fila por
 * dato: SQLite limita los parámetros, y el plan gratuito de Workers da 10 ms de CPU por petición.
 */
const upsertEpisodios = (db: Db, animeSlug: string, episodios: EpisodioUpload[], now: Date) =>
  db
    .insert(episodio)
    .select(
      // Las columnas, en el orden de la tabla. `where true` separa el `on` de `on conflict`.
      sql`select ${animeSlug}, value ->> 'number', value ->> 'url', ${now.getTime()}
        from json_each(${JSON.stringify(episodios)}) where true`,
    )
    .onConflictDoUpdate({
      target: [episodio.animeSlug, episodio.number],
      // `detectedAt` no se toca: es la primera detección.
      set: { url: sql`excluded.url` },
      setWhere: sql`excluded.url <> ${episodio.url}`,
    });

async function findAnime(db: Db, slug: string): Promise<Anime | null> {
  const [found] = await db
    .select({
      title: anime.title,
      imageUrl: anime.imageUrl,
      description: anime.description,
      updatedAt: anime.updatedAt,
      listedCount: anime.listedCount,
      listedLast: anime.listedLast,
      episodios: sql<string>`(
        select json_group_array(json_array(number, url, special, detected_at))
        from ${episodio} where anime_slug = ${slug}
      )`,
    })
    .from(anime)
    .where(eq(anime.slug, slug));
  if (!found) return null;

  const rows = JSON.parse(found.episodios) as [number, string, 0 | 1, number][];
  const { title, imageUrl, description } = found;
  return {
    slug,
    title,
    imageUrl,
    description,
    listed: listedFrom(found),
    updatedAt: found.updatedAt.toISOString(),
    episodios: rows
      .sort(([a], [b]) => a - b)
      .map(([number, url, special, detectedAt]) => ({
        number,
        url,
        special: special === 1,
        detectedAt: new Date(detectedAt).toISOString(),
      })),
  };
}
