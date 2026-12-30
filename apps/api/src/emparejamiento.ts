import {
  busquedaValidMs,
  type Emparejamiento,
  type EmparejamientoRequest,
  type EmparejamientoResult,
  emparejamientoPath,
  emparejamientoRequest,
  type FichaPorEmparejar,
  type FichaRef,
  isClearMatch,
  porEmparejarPath,
  type SitioId,
  vistosPorEmparejarPath,
} from "@rice-anime/shared";
import { and, desc, eq, isNotNull, isNull, ne, not, or, type SQLWrapper, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { isDecidedIn, isPrincipalOf } from "./anime.ts";
import { readBody } from "./body.ts";
import { fichaParams, readFichaRef, readOtroSitio } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfFicha } from "./db/de-ficha.ts";
import {
  emparejamiento,
  episodio,
  ficha,
  emparejamientoManual as manual,
  seguimiento,
  visto,
} from "./db/schema.ts";
import {
  armarGrupos,
  type Enlace,
  fichasDeGrupos,
  guardarGrupos,
  readVecinas,
  selectVecinas,
} from "./grupos.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { bumpVistosWith } from "./version-de-vistos.ts";
import { hasFiltro, type Vista } from "./vista.ts";

/** Emparejar las Fichas que son claramente el mismo Anime, para todos los Usuarios. */
export function emparejamientoRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(porEmparejarPath(":otro"), requireSession, async (c) =>
    c.json<FichaPorEmparejar[]>(
      await findPorEmparejar(db, c.var.vista, c.var.user.id, readOtroSitio(c)),
    ),
  );

  routes.get(vistosPorEmparejarPath(":otro"), requireSession, async (c) =>
    c.json<FichaPorEmparejar[]>(
      await findPorEmparejar(db, c.var.vista, c.var.user.id, readOtroSitio(c), visto),
    ),
  );

  routes.put(emparejamientoPath(fichaParams, ":otro"), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const otroSitio = readOtroSitio(c);
    if (ref.sitio === otroSitio) throw new HTTPException(400);
    const request = await readBody(c, emparejamientoRequest);
    const result = await saveSearch(db, ref, otroSitio, request);
    if (!result) throw new HTTPException(404);
    return c.json<Emparejamiento>({ result });
  });

  return routes;
}

/** Una búsqueda de entonces o de antes ya no vale. */
export const oldestSearch = () => Date.now() - busquedaValidMs;

/**
 * No se emparejó, y desde que se buscó avanzó la lista de su Ficha o pasó mucho tiempo: ese Sitio puede
 * haberlo publicado después. Para una consulta que una las dos tablas.
 */
export const isSearchOutdated = (oldest: number | SQLWrapper = oldestSearch()) =>
  sql<number>`(${emparejamiento.otroSlug} is null and (
    ${emparejamiento.listedLast} is not ${ficha.listedLast}
    or ${emparejamiento.searchedAt} <= ${oldest}
  ))`;

/** Toca buscar esa Ficha en ese Sitio: nadie lo ha hecho, o ya no vale. Para la misma consulta. */
const isToSearch = () => or(isNull(emparejamiento.result), isSearchOutdated());

/**
 * Lo que un Usuario sigue, o sus Vistos, y toca buscar en ese Sitio: nada, si no se usa. Lo que ya decidió a
 * mano no hace falta. Es la Ficha que sigue o, si puede ser de un Sitio apagado o que la app no conoce, la
 * primera de su Anime.
 */
const findPorEmparejar = async (
  db: Db,
  vista: Vista,
  userId: string,
  otroSitio: SitioId,
  suyos: typeof seguimiento | typeof visto = seguimiento,
) => {
  if (!vista.usados.some(({ id }) => id === otroSitio)) return [];
  const seguida = hasFiltro(vista)
    ? isPrincipalOf(vista, ficha, userId, suyos)
    : isOfFicha(ficha, suyos);
  return db
    .select({ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title })
    .from(suyos)
    .innerJoin(ficha, seguida)
    .leftJoin(
      emparejamiento,
      and(isOfFicha(emparejamiento, ficha), eq(emparejamiento.otroSitio, otroSitio)),
    )
    .where(
      and(
        eq(suyos.userId, userId),
        ne(ficha.sitio, otroSitio),
        not(isDecidedIn(otroSitio, userId, ficha)),
        isToSearch(),
      ),
    )
    .orderBy(desc("markedAt" in suyos ? suyos.markedAt : suyos.createdAt), ficha.slug);
};

/** Una Ficha del Catálogo, con su numeración si se leyó su lista entera y no está vacía. */
const selectFicha = (db: Db, ref: FichaRef) =>
  db
    .select({
      ...{ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title },
      listedCount: ficha.listedCount,
      listedLast: ficha.listedLast,
      first: sql<number | null>`min(${episodio.number})`,
      last: sql<number | null>`max(${episodio.number})`,
    })
    .from(ficha)
    .leftJoin(episodio, isOfFicha(episodio, ficha))
    .where(isOfFicha(ficha, ref))
    .groupBy(ficha.sitio, ficha.slug);

function readFicha([found]: Awaited<ReturnType<typeof selectFicha>>) {
  if (!found) return null;
  const { listedCount, first, last, ...rest } = found;
  const isKnown = listedCount !== null && first !== null && last !== null;
  return { ...rest, numeracion: isKnown ? { first, last } : null };
}

/** Una Ficha y las que se emparejaron solas con ella, para todos los Usuarios: su Sitio y su slug. */
const grupoDe = (ref: FichaRef) =>
  sql`select ${ref.sitio} as sitio, ${ref.slug} as slug
    union select ${emparejamiento.otroSitio}, ${emparejamiento.otroSlug} from ${emparejamiento}
      where ${and(isOfFicha(emparejamiento, ref), isNotNull(emparejamiento.otroSlug))}`;

/** Las de esas dos, con cada Usuario que decidió algo a mano de alguna. */
const deCadaUsuario = (one: FichaRef, other: FichaRef) => sql`
  select usuario.user_id, una.sitio, una.slug from (
    select distinct ${manual.userId} as user_id from (${grupoDe(one)} union ${grupoDe(other)}) as una
      cross join ${manual} on ${isOfFicha(manual, columnsOf("una"))}
  ) as usuario cross join (${grupoDe(one)} union ${grupoDe(other)}) as una`;

const columnsOf = (table: string): FichaColumns => ({
  sitio: sql.raw(`${table}.sitio`),
  slug: sql.raw(`${table}.slug`),
});

/**
 * Guarda lo que se encontró de una Ficha en otro Sitio, y devuelve cómo quedó; `null` si falta alguna en el Catálogo.
 * Empareja solo si está claro y caben en el mismo grupo, y nunca deshace un emparejamiento.
 */
async function saveSearch(
  db: Db,
  ref: FichaRef,
  otroSitio: SitioId,
  request: EmparejamientoRequest,
): Promise<EmparejamientoResult | null> {
  // Un "no está" vale para todos: antes se mira si el Catálogo ya tiene la del mismo slug.
  const otra = { sitio: otroSitio, slug: request.found === "one" ? request.slug : ref.slug };
  const [ones, others, deOne, deOther, vecinas] = await db.batch([
    selectFicha(db, ref),
    selectFicha(db, otra),
    db.all<FichaRef>(grupoDe(ref)),
    db.all<FichaRef>(grupoDe(otra)),
    selectVecinas(db, deCadaUsuario(ref, otra)),
  ]);
  const one = readFicha(ones);
  const other = request.found === "unclear" ? null : readFicha(others);
  if (!one || (request.found === "one" && !other)) return null;

  const now = Date.now();
  const key = [emparejamiento.sitio, emparejamiento.slug, emparejamiento.otroSitio];
  const saveUnpaired = db
    .insert(emparejamiento)
    .values({
      ...ref,
      otroSitio,
      result: request.found === "none" && !other ? "missing" : "unclear",
      listedLast: one.listedLast,
      searchedAt: new Date(now),
    })
    .onConflictDoUpdate({
      target: key,
      set: {
        result: sql`excluded.result`,
        listedLast: sql`excluded.listed_last`,
        searchedAt: sql`excluded.searched_at`,
      },
      setWhere: isNull(emparejamiento.otroSlug),
    });
  const find = db
    .select({ result: emparejamiento.result })
    .from(emparejamiento)
    .where(and(isOfFicha(emparejamiento, ref), eq(emparejamiento.otroSitio, otroSitio)));

  // Dos del mismo Sitio no caben en un grupo. También pasa si ya estaban juntas: no hay nada que guardar.
  const isTaken = deOne.some((a) => deOther.some((b) => a.sitio === b.sitio));
  if (!other || isTaken || !isClearMatch(one, other)) {
    // La primera vez, sus Vistos pasan a decir que ya se buscó ahí.
    const isFirst = sql`not exists (select 1 from ${emparejamiento}
      where ${and(isOfFicha(emparejamiento, ref), eq(emparejamiento.otroSitio, otroSitio))})`;
    const [, , [saved]] = await db.batch([
      ...([bumpVistosWith(db, deOne, isFirst), saveUnpaired, find] as const),
    ]);
    return saved?.result ?? null;
  }

  // Cada una de un grupo con cada una del otro, en los dos sentidos. O todas, o ninguna.
  const savePairs = db
    .insert(emparejamiento)
    .select(
      sql`with una as (${grupoDe(ref)}), otra as (${grupoDe(otra)}),
        par(sitio, slug, otro_sitio, otro_slug) as (
          select una.sitio, una.slug, otra.sitio, otra.slug from una join otra
          union all select otra.sitio, otra.slug, una.sitio, una.slug from una join otra
        )
        select par.sitio, par.slug, par.otro_sitio, par.otro_slug, 'paired', ${ficha.listedLast}, ${now}
        from par cross join ${ficha} on ${isOfFicha(ficha, columnsOf("par"))}
        where not exists (select 1 from una join otra on otra.sitio = una.sitio)`,
    )
    .onConflictDoUpdate({
      target: key,
      set: {
        otroSlug: sql`excluded.otro_slug`,
        result: sql`excluded.result`,
        listedLast: sql`excluded.listed_last`,
        searchedAt: sql`excluded.searched_at`,
      },
    });
  const isSaved = sql`exists (select 1 from ${emparejamiento} where ${and(
    isOfFicha(emparejamiento, ref),
    eq(emparejamiento.otroSitio, otra.sitio),
    eq(emparejamiento.otroSlug, otra.slug),
  )})`;
  const { guardar, fichas } = regroup(readVecinas(vecinas), [ref, otra], [deOne, deOther]);
  // Si mientras tanto alguna se emparejó con otra, lo segundo lo deja como dudoso, y a nadie le cambia nada.
  const [, , [saved]] = await db.batch([
    ...([savePairs, saveUnpaired, find] as const),
    ...(fichas.length > 0 ? guardarGrupos(db, guardar, fichas, isSaved) : []),
    bumpVistosWith(db, [...deOne, ...deOther, ...fichas]),
  ]);
  return saved?.result ?? null;
}

/**
 * Cómo quedan los Animes de cada Usuario que decidió algo a mano, al unirse esos dos grupos. Lo que ya veía junto va
 * antes que lo nuevo: si en el suyo no cabe, lo deja como estaba, con dudas.
 */
function regroup(
  usuarios: ReturnType<typeof readVecinas>,
  par: Enlace,
  [deOne, deOther]: [FichaRef[], FichaRef[]],
) {
  const nuevos = deOne.flatMap((one) => deOther.map((other): Enlace => [one, other]));
  const armados = usuarios.map(({ userId, decisiones, enlaces }) => ({
    userId,
    ...armarGrupos(decisiones, [...enlaces, par, ...nuevos]),
  }));
  return {
    guardar: armados.flatMap(({ userId, guardar }) => guardar.map((one) => ({ ...one, userId }))),
    fichas: armados.flatMap(({ userId, grupos }) => fichasDeGrupos(userId, grupos)),
  };
}
