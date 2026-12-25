import {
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
  sitioId,
} from "@rice-anime/shared";
import { and, desc, eq, isNotNull, isNull, ne, not, or, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { isDecidedIn } from "./anime.ts";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import { fichaParams, isOfFicha, readFichaRef } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { emparejamiento, episodio, ficha, seguimiento } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/** Emparejar las Fichas que son claramente el mismo Anime, para todos los Usuarios. */
export function emparejamientoRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(porEmparejarPath(":otro"), requireSession({ db, auth }), async (c) =>
    c.json<FichaPorEmparejar[]>(await findPorEmparejar(db, c.var.user.id, readSitio(c))),
  );

  routes.put(emparejamientoPath(fichaParams, ":otro"), requireSession({ db, auth }), async (c) => {
    const ref = readFichaRef(c);
    const otroSitio = readSitio(c);
    if (ref.sitio === otroSitio) throw new HTTPException(400);
    const request = await readBody(c, emparejamientoRequest);
    const result = await saveSearch(db, ref, otroSitio, request);
    if (!result) throw new HTTPException(404);
    return c.json<Emparejamiento>({ result });
  });

  return routes;
}

/** El otro Sitio, el de la ruta. Responde 400 si no existe. */
function readSitio(c: Context) {
  const sitio = sitioId.safeParse(c.req.param("otro"));
  if (!sitio.success) throw new HTTPException(400);
  return sitio.data;
}

/**
 * No se emparejó, y desde que se buscó avanzó la lista de su Ficha: el otro Sitio puede haberlo publicado
 * después. Para una consulta que una las dos tablas.
 */
export const isSearchOutdated = sql<number>`(${emparejamiento.otroSlug} is null
  and ${emparejamiento.listedLast} is not ${ficha.listedLast})`;

/**
 * Lo que un Usuario sigue y no se ha buscado en ese Sitio. Lo que no se emparejó se busca otra vez cuando
 * su lista de Episodios avanza: el otro Sitio puede haberlo publicado después. Lo que el Usuario ya
 * decidió a mano no hace falta.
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
        or(isNull(emparejamiento.result), isSearchOutdated),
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
  const [one, other] = await Promise.all([
    findFicha(db, ref),
    request.found === "one" ? findFicha(db, { sitio: otroSitio, slug: request.slug }) : null,
  ]);
  if (!one || (request.found === "one" && !other)) return null;

  const now = Date.now();
  const key = [emparejamiento.sitio, emparejamiento.slug, emparejamiento.otroSitio];
  const saveUnpaired = db
    .insert(emparejamiento)
    .values({
      ...ref,
      otroSitio,
      result: request.found === "none" ? "missing" : "unclear",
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
  const [, , [saved]] = await db.batch([savePair, saveUnpaired, find]);
  return saved?.result ?? null;
}
