import { descartePath, type FichaRef } from "@rice-anime/shared";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type AnyUsuario, isOfAnime } from "./anime.ts";
import type { RouteDependencies } from "./auth.ts";
import { fichaParams, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfFicha, isOfSome } from "./db/de-ficha.ts";
import { animeDescartado, ficha } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/*
 * Los Animes nuevos que un Usuario descartó. Cada uno se guarda por la Ficha que vio, y vale para todas las
 * del Anime. Un descarte deshecho no se borra: se queda con la fecha `restored`, para que sus otros
 * Dispositivos sepan que ya lo conoce y no le avisen.
 */

const restored = new Date(0);

export function descartesRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const path = descartePath(fichaParams);

  routes.put(path, requireSession({ db, auth }), async (c) => {
    const ref = readFichaRef(c);
    const [found] = await db.select({ slug: ficha.slug }).from(ficha).where(isOfFicha(ficha, ref));
    if (!found) throw new HTTPException(404);
    const discardedAt = new Date();
    await db
      .insert(animeDescartado)
      .values({ userId: c.var.user.id, ...ref, discardedAt })
      .onConflictDoUpdate({ target: key, set: { discardedAt } });
    return c.body(null, 204);
  });

  routes.delete(path, requireSession({ db, auth }), async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    await db
      .update(animeDescartado)
      .set({ discardedAt: restored })
      .where(and(eq(animeDescartado.userId, userId), isOfAnime(animeDescartado, userId, ref)));
    return c.body(null, 204);
  });

  return routes;
}

const key = [animeDescartado.userId, animeDescartado.sitio, animeDescartado.slug];
const lastDiscardedAt = sql<number | null>`max(${animeDescartado.discardedAt})`;

/** Qué hizo un Usuario con el Anime de una Ficha. `null` si nunca lo descartó. */
export const descarteOf = (userId: AnyUsuario, ref: FichaRef | FichaColumns) =>
  sql<"discarded" | "restored" | null>`(
    select case when ${lastDiscardedAt} > ${restored.getTime()} then 'discarded'
      when ${lastDiscardedAt} is not null then 'restored' end
    from ${animeDescartado}
    where ${and(eq(animeDescartado.userId, userId), isOfAnime(animeDescartado, userId, ref))}
  )`;

/** Lo que hizo con un Anime vale desde ahora para cada una de sus Fichas, aunque dejen de ir juntas. */
export const spreadDescarteStatements = (db: Db, userId: string, fichas: FichaRef[]) =>
  fichas.map((one) =>
    db
      .insert(animeDescartado)
      .select(
        sql`select ${animeDescartado.userId}, ${one.sitio}, ${one.slug}, ${lastDiscardedAt}
          from ${animeDescartado}
          where ${and(eq(animeDescartado.userId, userId), isOfSome(animeDescartado, fichas))}
          group by ${animeDescartado.userId}`,
      )
      .onConflictDoUpdate({
        target: key,
        set: { discardedAt: sql`excluded.discarded_at` },
      }),
  );
