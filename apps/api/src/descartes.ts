import { descarteRequest, descartesPath, type FichaRef } from "@rice-anime/shared";
import { and, eq, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type AnyUsuario, isOfAnime } from "./anime.ts";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfSome } from "./db/de-ficha.ts";
import { animeDescartado, ficha } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/*
 * Los Animes nuevos que un Usuario descartó. Cada uno se guarda por las Fichas que se le conocían, y vale
 * para todas las del Anime. Un descarte deshecho no se borra: se queda como `restored`, para que sus otros
 * Dispositivos sepan que ya lo conoce y no le avisen.
 */

export function descartesRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.put(descartesPath, requireSession({ db, auth }), async (c) => {
    const { fichas, isDiscarded } = await readBody(c, descarteRequest);
    const userId = c.var.user.id;
    if (!isDiscarded) await restore(db, userId, fichas);
    else if (!(await discard(db, userId, fichas))) throw new HTTPException(404);
    return c.body(null, 204);
  });

  return routes;
}

/** Se guarda por cada Ficha que está en el Catálogo. Devuelve si había alguna. */
async function discard(db: Db, userId: string, fichas: FichaRef[]) {
  const saved = await db
    .insert(animeDescartado)
    .select(
      sql`select ${userId}, ${ficha.sitio}, ${ficha.slug}, ${Date.now()}, false from ${ficha}
        where ${isOfSome(ficha, fichas)}`,
    )
    .onConflictDoUpdate({ target: key, set: replaced })
    .returning({ slug: animeDescartado.slug });
  return saved.length > 0;
}

/** También el que se guardó por otra Ficha que ahora va con alguna de esas. */
const restore = (db: Db, userId: string, fichas: FichaRef[]) =>
  db
    .update(animeDescartado)
    .set({ restored: true })
    .where(
      and(
        eq(animeDescartado.userId, userId),
        or(...fichas.map((one) => isOfAnime(animeDescartado, userId, one))),
      ),
    );

const key = [animeDescartado.userId, animeDescartado.sitio, animeDescartado.slug];
const replaced = {
  discardedAt: sql`excluded.discarded_at`,
  restored: sql`excluded.restored`,
};
/** Con una de sus Fichas sin deshacer, el Anime sigue descartado. */
const areAllRestored = sql`min(${animeDescartado.restored})`;

/** Qué hizo un Usuario con el Anime de una Ficha. `null` si nunca lo descartó. */
export const descarteOf = (userId: AnyUsuario, ref: FichaRef | FichaColumns) =>
  sql<"discarded" | "restored" | null>`(
    select case ${areAllRestored} when false then 'discarded' when true then 'restored' end
    from ${animeDescartado}
    where ${and(eq(animeDescartado.userId, userId), isOfAnime(animeDescartado, userId, ref))}
  )`;

/** Lo que hizo con un Anime vale desde ahora para cada una de sus Fichas, aunque dejen de ir juntas. */
export const spreadDescarteStatements = (db: Db, userId: string, fichas: FichaRef[]) =>
  fichas.map((one) =>
    db
      .insert(animeDescartado)
      .select(
        sql`select ${animeDescartado.userId}, ${one.sitio}, ${one.slug},
            max(${animeDescartado.discardedAt}), ${areAllRestored}
          from ${animeDescartado}
          where ${and(eq(animeDescartado.userId, userId), isOfSome(animeDescartado, fichas))}
          group by ${animeDescartado.userId}`,
      )
      .onConflictDoUpdate({ target: key, set: replaced }),
  );
