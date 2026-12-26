import { episodioUrl, type UltimoAgregado, ultimosAgregadosPath } from "@rice-anime/shared";
import { asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { RouteDependencies } from "./auth.ts";
import type { Db } from "./db/db.ts";
import { anime, episodio, ultimoAgregado } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/** Los Últimos agregados, los mismos para todos los Usuarios. Los escribe la Revisión. */
export function ultimosAgregadosRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(ultimosAgregadosPath, requireSession({ db, auth }), async (c) => {
    const found = await db
      .select({
        slug: ultimoAgregado.animeSlug,
        title: anime.title,
        number: ultimoAgregado.number,
        imageUrl: ultimoAgregado.imageUrl,
      })
      .from(ultimoAgregado)
      .innerJoin(anime, eq(anime.slug, ultimoAgregado.animeSlug))
      .orderBy(asc(ultimoAgregado.position));
    return c.json<UltimoAgregado[]>(found);
  });

  return routes;
}

/**
 * Reemplaza la lista y añade al Catálogo lo que no tenga. Lo que ya tenía no se toca: del inicio
 * solo se conoce un Episodio de cada Anime, ni su portada, ni su descripción, ni su lista completa.
 */
export async function saveUltimosAgregados(db: Db, ultimos: UltimoAgregado[]) {
  const now = Date.now();
  // Como un solo JSON, por lo mismo que los Episodios de un Anime.
  const rows = sql`json_each(${JSON.stringify(
    ultimos.map((one) => ({ ...one, url: episodioUrl(one.slug, one.number) })),
  )})`;
  // En una sola transacción: nadie ve la lista a medias, y un fallo deja la anterior.
  // Las columnas van en el orden de su tabla. `where true` separa el `from` de `on conflict`.
  await db.batch([
    db
      .insert(anime)
      .select(
        sql`select value ->> 'slug', value ->> 'title', null, null, ${now}, null, null, null
          from ${rows} where true`,
      )
      .onConflictDoNothing(),
    db
      .insert(episodio)
      .select(
        sql`select value ->> 'slug', value ->> 'number', value ->> 'url', ${now}
          from ${rows} where true`,
      )
      .onConflictDoNothing(),
    db.delete(ultimoAgregado),
    db
      .insert(ultimoAgregado)
      .select(
        sql`select key, value ->> 'slug', value ->> 'number', value ->> 'imageUrl' from ${rows}`,
      ),
  ]);
}
