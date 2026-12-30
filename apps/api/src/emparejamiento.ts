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
} from "@rice-anime/shared";
import { and, desc, eq, isNotNull, isNull, ne, not, or, type SQLWrapper, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { isDecidedIn } from "./anime.ts";
import { readBody } from "./body.ts";
import { fichaParams, readFichaRef, readOtroSitio } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import { emparejamiento, episodio, ficha, seguimiento } from "./db/schema.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { bumpVistosWith } from "./version-de-vistos.ts";

/** Emparejar las Fichas que son claramente el mismo Anime, para todos los Usuarios. */
export function emparejamientoRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(porEmparejarPath(":otro"), requireSession, async (c) =>
    c.json<FichaPorEmparejar[]>(await findPorEmparejar(db, c.var.user.id, readOtroSitio(c))),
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
 * No se emparejó, y desde que se buscó avanzó la lista de su Ficha o pasó mucho tiempo: el otro Sitio puede
 * haberlo publicado después. Para una consulta que una las dos tablas.
 */
export const isSearchOutdated = (oldest: number | SQLWrapper = oldestSearch()) =>
  sql<number>`(${emparejamiento.otroSlug} is null and (
    ${emparejamiento.listedLast} is not ${ficha.listedLast}
    or ${emparejamiento.searchedAt} <= ${oldest}
  ))`;

/** Toca buscar esa Ficha en el otro Sitio: nadie lo ha hecho, o ya no vale. Para la misma consulta. */
export const isToSearch = () => or(isNull(emparejamiento.result), isSearchOutdated());

/**
 * Lo que un Usuario sigue y toca buscar en ese Sitio. Lo que ya decidió a mano no hace falta.
 */
const findPorEmparejar = (db: Db, userId: string, otroSitio: SitioId) =>
  db
    .select({ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title })
    .from(seguimiento)
    .innerJoin(ficha, isOfFicha(ficha, seguimiento))
    .leftJoin(
      emparejamiento,
      and(isOfFicha(emparejamiento, seguimiento), eq(emparejamiento.otroSitio, otroSitio)),
    )
    .where(
      and(
        eq(seguimiento.userId, userId),
        ne(seguimiento.sitio, otroSitio),
        not(isDecidedIn(otroSitio, userId, seguimiento)),
        isToSearch(),
      ),
    )
    .orderBy(desc(seguimiento.createdAt), ficha.slug);

/** Una Ficha del Catálogo, con su numeración si se leyó su lista entera y no está vacía. */
async function findFicha(db: Db, ref: FichaRef) {
  const [found] = await db
    .select({
      title: ficha.title,
      listedCount: ficha.listedCount,
      listedLast: ficha.listedLast,
      first: sql<number | null>`min(${episodio.number})`,
      last: sql<number | null>`max(${episodio.number})`,
    })
    .from(ficha)
    .leftJoin(episodio, isOfFicha(episodio, ficha))
    .where(isOfFicha(ficha, ref))
    .groupBy(ficha.sitio, ficha.slug);
  if (!found) return null;
  const { title, listedCount, listedLast, first, last } = found;
  const isKnown = listedCount !== null && first !== null && last !== null;
  return { ...ref, title, listedLast, numeracion: isKnown ? { first, last } : null };
}

/**
 * Guarda lo que se encontró de una Ficha en otro Sitio, y devuelve cómo quedó; `null` si falta alguna en
 * el Catálogo. Empareja solo si está claro y las dos están libres, y nunca deshace un emparejamiento.
 */
async function saveSearch(
  db: Db,
  ref: FichaRef,
  otroSitio: SitioId,
  request: EmparejamientoRequest,
): Promise<EmparejamientoResult | null> {
  // Un "no está" vale para todos: antes se mira si el Catálogo ya tiene la del mismo slug.
  const slug = request.found === "one" ? request.slug : ref.slug;
  const [one, other] = await Promise.all([
    findFicha(db, ref),
    request.found === "unclear" ? null : findFicha(db, { sitio: otroSitio, slug }),
  ]);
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

  if (!other || !isClearMatch(one, other)) {
    const [, [saved]] = await db.batch([saveUnpaired, find]);
    return saved?.result ?? null;
  }
  // Las dos filas, o ninguna. En el orden de las columnas de la tabla.
  const rows = sql`select ${one.sitio}, ${one.slug}, ${other.sitio}, ${other.slug}, 'paired', ${one.listedLast}, ${now}
    union all
    select ${other.sitio}, ${other.slug}, ${one.sitio}, ${one.slug}, 'paired', ${other.listedLast}, ${now}`;
  const isTaken = or(
    and(isOfFicha(emparejamiento, one), eq(emparejamiento.otroSitio, other.sitio)),
    and(isOfFicha(emparejamiento, other), eq(emparejamiento.otroSitio, one.sitio)),
  );
  const savePair = db
    .insert(emparejamiento)
    .select(
      sql`select * from (${rows}) where not exists (
        select 1 from ${emparejamiento} where ${and(isTaken, isNotNull(emparejamiento.otroSlug))}
      )`,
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
  // Si alguna ya estaba emparejada con otra, la segunda lo deja como dudoso.
  const [, , [saved]] = await db.batch([
    ...([savePair, saveUnpaired, find] as const),
    bumpVistosWith(db, [one, other]),
  ]);
  return saved?.result ?? null;
}
