import {
  type FichaRef,
  type Seguimiento,
  type Visto,
  vistoPath,
  vistoRequest,
  vistosPath,
} from "@rice-anime/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  type AnyUsuario,
  estadoOf,
  fichasJson,
  isOfAnime,
  isPrincipalOf,
  isSeguimientoOf,
  isVistoOf,
  isVistoQueGuarda,
  readFichas,
  tipoOf,
} from "./anime.ts";
import { readBody } from "./body.ts";
import { fichaParams, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import { ficha, seguimiento, visto } from "./db/schema.ts";
import { keepCola } from "./descargas.ts";
import { selectSeguimientos, toSeguimiento } from "./seguimiento.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";

/** Los Vistos del Usuario de la sesión. Nada de la petición dice de quién son. */
export function vistosRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const all = selectVistos(db, sql.placeholder("userId")).prepare();

  routes.get(vistosPath, requireSession, async (c) =>
    c.json<Visto[]>((await all.all({ userId: c.var.user.id })).map(toVisto)),
  );

  routes.put(vistoPath(fichaParams), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    const { calificacion } = await readBody(c, vistoRequest);
    const [found] = await db.select({ slug: ficha.slug }).from(ficha).where(isOfFicha(ficha, ref));
    if (!found) throw new HTTPException(404);

    const [, marked, , , [saved]] = await markVisto(db, userId, ref, calificacion);
    // No está finalizado: lo dice su Sitio, o no dice nada.
    if (marked.rowsAffected === 0 || !saved) throw new HTTPException(409);
    return c.json<Visto>(toVisto(saved));
  });

  routes.patch(vistoPath(fichaParams), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    const { calificacion } = await readBody(c, vistoRequest);
    const [, [saved]] = await db.batch([
      db
        .update(visto)
        .set({ calificacion, ratedAt: new Date() })
        .where(and(eq(visto.userId, userId), isVistoOf(userId, ref))),
      selectVistos(db, userId, ref),
    ]);
    // Otro Dispositivo pudo quitarlo: no se vuelve a marcar.
    if (!saved) throw new HTTPException(404);
    return c.json<Visto>(toVisto(saved));
  });

  routes.delete(vistoPath(fichaParams), requireSession, async (c) => {
    const [, , [followed]] = await unmarkVisto(db, c.var.user.id, readFichaRef(c));
    return c.json<Seguimiento | null>(followed ? toSeguimiento(followed) : null);
  });

  return routes;
}

/**
 * Marca el Anime y deja de seguirlo, todo a la vez: nunca queda en los dos, ni en ninguno. Si no está finalizado
 * no cambia nada. Lo que estaba en la cola de sus Dispositivos termina de bajar.
 */
function markVisto(db: Db, userId: string, ref: FichaRef, calificacion: number) {
  const isFinished = eq(estadoOf(userId, ref), "finished");
  const now = Date.now();
  // Si ya marcó el Anime desde otra Ficha, es ese el que cambia.
  const suFicha = sql`(
    select ${visto.sitio} as sitio, ${visto.slug} as slug, 0 as lugar
      from ${visto} where ${isVistoOf(userId, ref)}
    union all select ${ref.sitio}, ${ref.slug}, 1 order by lugar limit 1
  )`;
  return db.batch([
    // Si lo sigue, vuelve con ese Seguimiento, y no con uno que guardara cualquiera de sus Vistos.
    db
      .update(visto)
      .set({ startEpisodio: null, followedAt: null })
      .where(
        and(
          isDelAnime(userId, ref)(visto),
          isFinished,
          sql`exists (select 1 from ${seguimiento} where ${isSeguimientoOf(userId, ref)})`,
        ),
      ),
    db
      .insert(visto)
      .select(
        sql`select ${userId}, de.sitio, de.slug, ${calificacion}, ${now}, ${now},
            ${seguimiento.startEpisodio}, ${seguimiento.createdAt}
          from ${suFicha} as de left join ${seguimiento} on ${isSeguimientoOf(userId, ref)}
          where ${isFinished}`,
      )
      .onConflictDoUpdate({
        target: [visto.userId, visto.sitio, visto.slug],
        set: {
          calificacion: sql`excluded.calificacion`,
          ratedAt: sql`excluded.rated_at`,
          // Si lo seguía otra vez, lo acaba de terminar: pasa a recién marcado.
          markedAt: sql`iif(excluded.followed_at is null, ${visto.markedAt}, excluded.marked_at)`,
          // Al repetirlo ya no se sigue, y vale lo que se guardó la primera vez.
          startEpisodio: sql`coalesce(excluded.start_episodio, ${visto.startEpisodio})`,
          followedAt: sql`coalesce(excluded.followed_at, ${visto.followedAt})`,
        },
      }),
    keepCola(db, userId, ref, isFinished),
    db
      .delete(seguimiento)
      .where(and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, userId, ref), isFinished)),
    selectVistos(db, userId, ref),
  ]);
}

/**
 * Le quita la marca y, si se seguía al ponerla, lo vuelve a seguir como estaba, todo a la vez. Si ya lo sigue otra
 * vez, ese Seguimiento no cambia. Con su fecha original, lo que salió mientras tanto cuenta como atrasado.
 */
const unmarkVisto = (db: Db, userId: string, ref: FichaRef) =>
  db.batch([
    db.insert(seguimiento).select(
      // Si marcó dos de sus Fichas antes de que se emparejaran, vuelve el más antiguo.
      sql`select ${visto.userId}, ${visto.sitio}, ${visto.slug}, ${visto.startEpisodio}, ${visto.followedAt}
        from ${visto}
        where ${isVistoQueGuarda(visto, isDelAnime(userId, ref))}
          and not exists (select 1 from ${seguimiento} where ${isSeguimientoOf(userId, ref)})`,
    ),
    db.delete(visto).where(isDelAnime(userId, ref)(visto)),
    selectSeguimientos(db, userId, ref),
  ]);

/** ¿La fila es un Visto de ese Usuario, de cualquiera de las Fichas del Anime? */
const isDelAnime = (userId: AnyUsuario, ref: FichaRef | typeof visto) => (table: typeof visto) =>
  and(eq(table.userId, userId), isOfAnime(table, userId, ref));

const guardado = alias(visto, "guardado");
/** Los Vistos de un Usuario, uno por Anime, o solo el del Anime de una Ficha. */
const selectVistos = (db: Db, userId: AnyUsuario, ref?: FichaRef) =>
  db
    .select({
      sitio: ficha.sitio,
      slug: ficha.slug,
      fichas: fichasJson(userId, visto),
      title: ficha.title,
      imageUrl: ficha.imageUrl,
      tipo: tipoOf(userId, visto),
      estado: estadoOf(userId, visto),
      calificacion: visto.calificacion,
      markedAt: visto.markedAt,
      startEpisodio: guardado.startEpisodio,
    })
    .from(visto)
    .innerJoin(ficha, isPrincipalOf(ficha, userId, visto))
    .leftJoin(guardado, isVistoQueGuarda(guardado, isDelAnime(userId, visto)))
    .where(and(eq(visto.userId, userId), isVistoOf(userId, ref ?? visto)))
    .orderBy(desc(visto.markedAt), ficha.slug, ficha.sitio);

const toVisto = (row: Awaited<ReturnType<typeof selectVistos>>[number]): Visto => ({
  ...row,
  fichas: readFichas(row.fichas),
  tipo: row.tipo ?? undefined,
  estado: row.estado ?? undefined,
  markedAt: row.markedAt.toISOString(),
  startEpisodio: row.startEpisodio ?? undefined,
});
