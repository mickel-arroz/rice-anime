import {
  type FichaRef,
  fichaKey,
  type IndiceDeVistos,
  isSameFicha,
  type TandaDeVistos,
  type TandaDeVistosQuery,
  tandaDeVistosQuery,
  tandaDeVistosRoute,
  tramosDeCalificacion,
  type Visto,
  type VistoEnIndice,
  type VistoGuardado,
  type VistoQuitado,
  vistoPath,
  vistoRequest,
  vistosEtag,
  vistosPath,
  vistosPorTanda,
  vistoTerminadoPath,
} from "@rice-anime/shared";
import { and, between, desc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  type AnyUsuario,
  buscadoEnJson,
  estadoOf,
  fichasConEtiquetasJson,
  fichasJson,
  isOfAnime,
  isPrincipalOf,
  isSeguimientoOf,
  isVistoOf,
  isVistoQueGuarda,
  readBuscadoEn,
  readFichas,
  readFichasConEtiquetas,
  sitioOrder,
  tipoOf,
} from "./anime.ts";
import { readBody } from "./body.ts";
import { fichaParams, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { isOfAnyFicha, isOfFicha } from "./db/de-ficha.ts";
import { ficha, seguimiento, visto } from "./db/schema.ts";
import { keepCola } from "./descargas.ts";
import { selectSeguimientos, toSeguimiento } from "./seguimiento.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { bumpVistosOf, selectVersion, versionFor } from "./version-de-vistos.ts";
import { apagadasOf, type Vista, visibles } from "./vista.ts";

/** Los Vistos del Usuario de la sesión. Nada de la petición dice de quién son. */
export function vistosRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(vistosPath, requireSession, async (c) => {
    const userId = c.var.user.id;
    const known = c.req.header("if-none-match");
    // Casi siempre no cambió nada: es lo único que se mira.
    if (known && known === vistosEtag(versionFor(c.var.vista, await selectVersion(db, userId)))) {
      return c.body(null, 304);
    }
    const [version, all] = await db.batch([
      selectVersion(db, userId),
      selectIndice(db, c.var.vista, userId),
    ]);
    return c.json<IndiceDeVistos>({
      version: versionFor(c.var.vista, version),
      vistos: all.flatMap((row) => toEnIndice(c.var.vista, row) ?? []),
    });
  });

  routes.get(tandaDeVistosRoute, requireSession, async (c) => {
    const query = tandaDeVistosQuery.safeParse(c.req.query());
    if (!query.success) throw new HTTPException(400);
    const tanda = await findTanda(db, c.var.vista, c.var.user.id, query.data);
    if (!tanda) throw new HTTPException(409);
    return c.json<TandaDeVistos>(tanda);
  });

  routes.put(vistoPath(fichaParams), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    const { calificacion } = await readBody(c, vistoRequest);
    const [, marked, , , [saved], [found], , version] = await markVisto(
      ...([db, c.var.vista, userId, ref, calificacion] as const),
    );
    if (!found) throw new HTTPException(404);
    const suVisto = saved && toEnIndice(c.var.vista, saved);
    // No está finalizado: lo dice su Sitio, o no dice nada.
    if (marked.rowsAffected === 0 || !suVisto) throw new HTTPException(409);
    return c.json<VistoGuardado>({
      version: versionFor(c.var.vista, version),
      visto: suVisto,
    });
  });

  routes.post(vistoTerminadoPath(fichaParams), requireSession, async (c) => {
    const [, marked, , , [saved], , , version] = await markVisto(
      ...([db, c.var.vista, c.var.user.id, readFichaRef(c), null] as const),
    );
    // Otro Dispositivo pudo quitarlo: no se vuelve a marcar.
    const suVisto = saved && toEnIndice(c.var.vista, saved);
    if (!suVisto) throw new HTTPException(404);
    if (marked.rowsAffected === 0) throw new HTTPException(409);
    return c.json<VistoGuardado>({
      version: versionFor(c.var.vista, version),
      visto: suVisto,
    });
  });

  routes.patch(vistoPath(fichaParams), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const userId = c.var.user.id;
    const { calificacion } = await readBody(c, vistoRequest);
    const [, [saved], , version] = await db.batch([
      db
        .update(visto)
        .set({ calificacion, ratedAt: new Date() })
        .where(and(eq(visto.userId, userId), isVistoOf(c.var.vista.activos, userId, ref))),
      selectIndice(db, c.var.vista, userId, ref),
      bumpVistosOf(db, userId),
      selectVersion(db, userId),
    ]);
    // Otro Dispositivo pudo quitarlo: no se vuelve a marcar.
    const suVisto = saved && toEnIndice(c.var.vista, saved);
    if (!suVisto) throw new HTTPException(404);
    return c.json<VistoGuardado>({
      version: versionFor(c.var.vista, version),
      visto: suVisto,
    });
  });

  routes.delete(vistoPath(fichaParams), requireSession, async (c) => {
    const [, , [followed], , version] = await unmarkVisto(
      ...([db, c.var.vista, c.var.user.id, readFichaRef(c)] as const),
    );
    return c.json<VistoQuitado>({
      version: versionFor(c.var.vista, version),
      seguimiento: followed ? toSeguimiento(c.var.vista, followed) : null,
    });
  });

  return routes;
}

/**
 * Marca el Anime y deja de seguirlo, todo a la vez: nunca queda en los dos, ni en ninguno. Si no está finalizado
 * o no está en el Catálogo, no cambia nada. Lo que estaba en la cola de sus Dispositivos termina de bajar. Sin
 * Calificación, solo vale para uno que ya es Visto, y conserva la suya.
 */
function markVisto(
  db: Db,
  vista: Vista,
  userId: string,
  ref: FichaRef,
  calificacion: number | null,
) {
  const isFinished = eq(estadoOf(vista, userId, ref), "finished");
  const now = Date.now();
  // Si ya marcó el Anime desde otra Ficha, es ese el que cambia.
  const suVisto = sql`select ${visto.sitio} as sitio, ${visto.slug} as slug,
      ${visto.calificacion} as calificacion, ${visto.ratedAt} as rated_at, 0 as lugar
    from ${visto} where ${isVistoOf(vista.activos, userId, ref)}`;
  const suFicha =
    calificacion === null
      ? sql`(${suVisto})`
      : sql`(${suVisto} union all select ${ref.sitio}, ${ref.slug}, null, null, 1 order by lugar limit 1)`;
  const rated =
    calificacion === null
      ? sql`de.calificacion, ${now}, de.rated_at`
      : sql`${calificacion}, ${now}, ${now}`;
  // Se mira con él ya marcado: "Ya lo terminé" no deja de seguir uno que otro Dispositivo quitó.
  const isMarked = sql`(${isFinished} and exists (select 1 from ${visto} where ${isVistoDe(vista, userId, ref)}))`;
  return db.batch([
    // Si lo sigue, vuelve con ese Seguimiento, y no con uno que guardara cualquiera de sus Vistos.
    db
      .update(visto)
      .set({ startEpisodio: null, followedAt: null })
      .where(
        and(
          isDelAnime(userId, ref)(visto),
          isFinished,
          sql`exists (select 1 from ${seguimiento} where ${isSeguimientoOf(vista.activos, userId, ref)})`,
        ),
      ),
    db
      .insert(visto)
      .select(
        sql`select ${userId}, de.sitio, de.slug, ${rated},
            ${seguimiento.startEpisodio}, ${seguimiento.createdAt}
          from ${suFicha} as de left join ${seguimiento} on ${isSeguimientoOf(vista.activos, userId, ref)}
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
    keepCola(db, vista.activos, userId, ref, isMarked),
    db
      .delete(seguimiento)
      .where(and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, userId, ref), isMarked)),
    selectIndice(db, vista, userId, ref),
    db.select({ slug: ficha.slug }).from(ficha).where(isOfFicha(ficha, ref)),
    bumpVistosOf(db, userId),
    selectVersion(db, userId),
  ]);
}

/**
 * Le quita la marca y, si se seguía al ponerla, lo vuelve a seguir como estaba, todo a la vez. Si ya lo sigue otra
 * vez, ese Seguimiento no cambia. Con su fecha original, lo que salió mientras tanto cuenta como atrasado.
 */
const unmarkVisto = (db: Db, vista: Vista, userId: string, ref: FichaRef) =>
  db.batch([
    db.insert(seguimiento).select(
      // Si marcó dos de sus Fichas antes de que se emparejaran, vuelve el más antiguo.
      sql`select ${visto.userId}, ${visto.sitio}, ${visto.slug}, ${visto.startEpisodio}, ${visto.followedAt}
        from ${visto}
        where ${isVistoQueGuarda(vista.activos, visto, isDelAnime(userId, ref))}
          and not exists (select 1 from ${seguimiento} where ${isSeguimientoOf(vista.activos, userId, ref)})`,
    ),
    db.delete(visto).where(isDelAnime(userId, ref)(visto)),
    selectSeguimientos(db, vista, userId, ref),
    bumpVistosOf(db, userId),
    selectVersion(db, userId),
  ]);

/** ¿La fila es un Visto de ese Usuario, de cualquiera de las Fichas del Anime? */
const isDelAnime = (userId: AnyUsuario, ref: FichaRef | typeof visto) => (table: typeof visto) =>
  and(eq(table.userId, userId), isOfAnime(table, userId, ref));

/** ¿La fila es un Visto de ese Usuario, y el que cuenta de su Anime? */
const isVistoDe = (vista: Vista, userId: string, ref: FichaRef | typeof visto = visto) =>
  and(eq(visto.userId, userId), isVistoOf(vista.activos, userId, ref));

const guardado = alias(visto, "guardado");
/** Lo justo de los Vistos de un Usuario, uno por Anime, o solo del de una Ficha. */
const selectIndice = (db: Db, vista: Vista, userId: string, ref?: FichaRef) =>
  db
    .select({
      fichas: fichasJson(userId, visto),
      buscadoEn: buscadoEnJson(userId, visto),
      calificacion: visto.calificacion,
      markedAt: visto.markedAt,
      startEpisodio: guardado.startEpisodio,
    })
    .from(visto)
    .leftJoin(guardado, isVistoQueGuarda(vista.activos, guardado, isDelAnime(userId, visto)))
    .where(isVistoDe(vista, userId, ref));

/** `null` si es solo de Sitios que la app no conoce. */
const toEnIndice = (
  vista: Vista,
  row: Awaited<ReturnType<typeof selectIndice>>[number],
): VistoEnIndice | null => {
  const todas = readFichas(vista.activos, row.fichas);
  const fichas = visibles(vista, todas);
  if (fichas.length === 0) return null;
  return {
    fichas,
    apagadas: apagadasOf(vista, todas),
    buscadoEn: readBuscadoEn(vista, row.buscadoEn),
    calificacion: row.calificacion,
    markedAt: row.markedAt.toISOString(),
    startEpisodio: row.startEpisodio ?? undefined,
  };
};

/* Las tandas de la lista "Vistos". */

const { compare } = new Intl.Collator("es");

/**
 * Una tanda de la lista, o `null` si los Vistos cambiaron desde la versión que se tiene, también mientras se leía.
 * Primero se busca cuáles son, y después se lee lo que enseñan solo esos.
 */
async function findTanda(
  db: Db,
  vista: Vista,
  userId: string,
  query: TandaDeVistosQuery,
): Promise<TandaDeVistos | null> {
  const { cuantos } = query;
  const [found, keys] = await db.batch([
    selectVersion(db, userId),
    selectKeys(db, vista, userId, query),
  ]);
  const version = versionFor(vista, found);
  if (query.version !== undefined && query.version !== version) return null;
  // De más, los de la siguiente tanda, solo para contarlos.
  const next = nextOf(keys, query)?.slice(0, cuantos + vistosPorTanda);
  if (!next) return null;
  const wanted = next.slice(0, cuantos);
  const siguen = next.length - wanted.length;
  if (wanted.length === 0) return { version, vistos: [], siguen };

  const [after, rows] = await db.batch([
    selectVersion(db, userId),
    selectCards(db, vista, userId, wanted),
  ]);
  if (versionFor(vista, after) !== version) return null;
  const cards = rows.map((row) => toVisto(vista, row));
  return {
    version,
    vistos: wanted.flatMap(
      ({ principal }) => cards.find((one) => isSameFicha(one, principal)) ?? [],
    ),
    siguen,
  };
}

/**
 * Los Vistos que pasan los filtros. Por últimos marcados salen ya en orden, y solo los que hacen falta: los da un
 * índice. Los otros órdenes comparan títulos como en español, que SQLite no sabe hacer: salen todos, y los ordena
 * `nextOf`.
 */
function selectKeys(db: Db, vista: Vista, userId: string, query: TandaDeVistosQuery) {
  const { orden, calificaciones, tipos, cuantos, despues } = query;
  const keys = db
    .select({
      fila: { sitio: visto.sitio, slug: visto.slug },
      principal: { sitio: ficha.sitio, slug: ficha.slug },
      title: ficha.title,
      calificacion: visto.calificacion,
    })
    .from(visto)
    .innerJoin(ficha, isPrincipalOf(vista, ficha, userId, visto));
  const passes = and(
    isVistoDe(vista, userId),
    or(
      ...calificaciones.map((tramo) => {
        const { min, max } = tramosDeCalificacion[tramo];
        return between(visto.calificacion, min, max);
      }),
    ),
    tipos.length > 0 ? inArray(tipoOf(vista, userId, visto), tipos) : undefined,
  );
  if (orden !== "marked") return keys.where(passes);
  const isAfter =
    despues &&
    sql`(${visto.markedAt}, ${visto.slug}, ${visto.sitio}) < (
      select ${anterior.markedAt}, ${anterior.slug}, ${anterior.sitio} from ${visto} as ${anterior}
      where ${eq(anterior.userId, userId)} and ${isOfAnime(anterior, userId, despues)}
      order by ${desc(anterior.ratedAt)}, ${sitioOrder(vista.activos, anterior.sitio)} limit 1
    )`;
  return keys
    .where(and(passes, isAfter))
    .orderBy(desc(visto.markedAt), desc(visto.slug), desc(visto.sitio))
    .limit(cuantos + vistosPorTanda);
}
const anterior = alias(visto, "anterior");

type Key = Awaited<ReturnType<typeof selectKeys>>[number];

/** Los que van detrás de `despues`, en su orden. `undefined` si ese ya no está. */
function nextOf(keys: Key[], { orden, despues }: TandaDeVistosQuery) {
  if (orden === "marked") return keys;
  // Los empates acaban en la Ficha: así tienen siempre el mismo orden.
  const byTitle = (a: Key, b: Key) =>
    compare(a.title, b.title) || compare(fichaKey(a.principal), fichaKey(b.principal));
  const sorted = keys.toSorted(
    orden === "az" ? byTitle : (a, b) => b.calificacion - a.calificacion || byTitle(a, b),
  );
  if (!despues) return sorted;
  const last = sorted.findIndex(({ principal }) => isSameFicha(principal, despues));
  return last === -1 ? undefined : sorted.slice(last + 1);
}

/** Lo que enseña la card de cada uno de esos Vistos, sin orden. */
const selectCards = (db: Db, vista: Vista, userId: string, keys: Key[]) =>
  db
    .select({
      sitio: ficha.sitio,
      slug: ficha.slug,
      fichas: fichasConEtiquetasJson(userId, visto),
      title: ficha.title,
      imageUrl: ficha.imageUrl,
      calificacion: visto.calificacion,
    })
    .from(visto)
    .innerJoin(ficha, isPrincipalOf(vista, ficha, userId, visto))
    .where(
      and(
        eq(visto.userId, userId),
        isOfAnyFicha(
          visto,
          sql`(select value ->> 'sitio', value ->> 'slug'
            from json_each(${JSON.stringify(keys.map(({ fila }) => fila))}))`,
        ),
      ),
    );

const toVisto = (vista: Vista, row: Awaited<ReturnType<typeof selectCards>>[number]): Visto => ({
  ...row,
  ...readFichasConEtiquetas(vista, row.fichas),
});
