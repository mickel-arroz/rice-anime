import {
  type EmparejamientoResult,
  type FichaDeAnime,
  type FichaEstado,
  type FichaRef,
  type FichasDeAnime,
  fichaDeAnimePath,
  fichaElegida,
  fichasDeAnimePath,
  isSameFicha,
  nextEpisodio,
  type SitioId,
  sitios,
} from "@rice-anime/shared";
import { and, asc, eq, max, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  anterioresJson,
  detectedAtOf,
  estadoOf,
  fichasJson,
  readAnteriores,
  readFichas,
  tipoOf,
} from "./anime.ts";
import { findAtraso } from "./atraso.ts";
import { readBody } from "./body.ts";
import { fichaParams, readFichaRef, readOtroSitio } from "./catalogo.ts";
import { type Correccion, correccionStatements, type Siguen } from "./correccion.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha, isOfSome } from "./db/de-ficha.ts";
import { emparejamiento, emparejamientoManual, episodio, ficha, seguimiento } from "./db/schema.ts";
import { isSearchOutdated } from "./emparejamiento.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";

/** Qué Fichas forman un Anime para el Usuario de la sesión, y lo que corrige a mano. Solo le afecta a él. */
export function fichasDeAnimeRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(fichasDeAnimePath(fichaParams), requireSession, async (c) => {
    const found = await findFichasDeAnime(db, c.var.user.id, readFichaRef(c));
    if (!found) throw new HTTPException(404);
    return c.json<FichasDeAnime>(found);
  });

  routes.put(fichaDeAnimePath(fichaParams, ":otro"), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const sitio = readOtroSitio(c);
    const { slug, startEpisodio } = await readBody(c, fichaElegida);
    const chosen = slug === null ? null : { sitio, slug };

    const userId = c.var.user.id;
    const correccion = await planCorreccion(db, userId, ref, { sitio, chosen });
    await assertStart(db, correccion, startEpisodio);
    const [first, ...rest] = correccionStatements(db, correccion, startEpisodio);
    if (first) await db.batch([first, ...rest]);
    // Desde una de las que siguen: la de la ruta puede ser la que se quitó.
    const saved = await findFichasDeAnime(db, userId, correccion.siguen[0]);
    if (!saved) throw new HTTPException(404);
    return c.json<FichasDeAnime>(saved);
  });

  return routes;
}

/** Las Fichas de un Anime, en el orden de los Sitios. `null` si esa no está en el Catálogo. */
async function findFichas(db: Db, userId: string, ref: FichaRef): Promise<FichaRef[] | null> {
  const [found] = await db
    .select({ fichas: fichasJson(userId, ref) })
    .from(ficha)
    .where(isOfFicha(ficha, ref));
  return found ? readFichas(found.fichas) : null;
}

const primerEpisodio = alias(episodio, "primer_episodio");
/** El menor y el mayor de los Episodios de una fila de `ficha`, como un JSON. */
const episodiosJson = (userId: string) =>
  sql<string | null>`(
    select json_object(
      'first', (select min(${primerEpisodio.number}) from ${episodio} as ${primerEpisodio}
        where ${isOfFicha(primerEpisodio, ficha)}),
      'last', ${episodio.number}, 'lastDetectedAt', ${detectedAtOf(userId, episodio)}
    ) from ${episodio} where ${isOfFicha(episodio, ficha)} order by ${episodio.number} desc limit 1
  )`;

/** Qué hay de un Anime en cada Sitio. `null` si esa Ficha no está en el Catálogo. */
async function findFichasDeAnime(
  db: Db,
  userId: string,
  ref: FichaRef,
): Promise<FichasDeAnime | null> {
  const fichas = await findFichas(db, userId, ref);
  if (!fichas) return null;
  const [vistas, detectados, manuales, buscadas, [deAnime]] = await db.batch([
    db
      .select({
        ...{ sitio: ficha.sitio, slug: ficha.slug, title: ficha.title, imageUrl: ficha.imageUrl },
        listedCount: ficha.listedCount,
        episodios: episodiosJson(userId),
      })
      .from(ficha)
      .where(isOfSome(ficha, fichas)),
    db
      .select({
        number: episodio.number,
        detectedAt: sql`min(${detectedAtOf(userId, episodio)})`.mapWith(episodio.detectedAt),
      })
      .from(episodio)
      .where(isOfSome(episodio, fichas))
      .groupBy(episodio.number)
      .orderBy(episodio.number),
    db
      .select()
      .from(emparejamientoManual)
      .where(and(eq(emparejamientoManual.userId, userId), isOfSome(emparejamientoManual, fichas))),
    db
      .select({
        sitio: emparejamiento.otroSitio,
        result: emparejamiento.result,
        isOutdated: isSearchOutdated(),
      })
      .from(emparejamiento)
      .innerJoin(ficha, isOfFicha(ficha, emparejamiento))
      .where(isOfFicha(emparejamiento, ref)),
    db
      .select({
        anteriores: anterioresJson(userId, ref),
        tipo: tipoOf(userId, ref),
        estado: estadoOf(userId, ref),
      })
      .from(ficha)
      .where(isOfFicha(ficha, ref)),
  ]);

  const deSitios = sitios.map(({ id }): FichaDeAnime => {
    const vista = vistas.find(({ sitio }) => sitio === id);
    const decided = manuales.filter(({ otroSitio }) => otroSitio === id);
    if (!vista) {
      if (decided.length > 0) return { sitio: id, estado: "none", ficha: null };
      const buscada = buscadas.find(({ sitio }) => sitio === id);
      return {
        ...{ sitio: id, estado: withoutFicha(buscada?.result), ficha: null },
        ...(buscada?.isOutdated && { isOutdated: true }),
      };
    }
    const isChosen = decided.some(({ chosen }) => chosen);
    const isPaired = fichas.length > 1 && decided.length === 0;
    const { sitio, episodios, listedCount, ...row } = vista;
    return {
      sitio,
      estado: isChosen ? "chosen" : isPaired ? "paired" : "own",
      ficha: {
        ...row,
        isListed: listedCount !== null,
        episodios: episodios === null ? null : readEpisodios(episodios),
      },
    };
  });
  return {
    sitios: deSitios,
    episodios: detectados.map(({ number, detectedAt }) => ({
      number,
      detectedAt: detectedAt.toISOString(),
    })),
    tipo: deAnime?.tipo ?? undefined,
    estado: deAnime?.estado ?? undefined,
    anteriores: readAnteriores(deAnime?.anteriores ?? "[]"),
    atraso: await findAtraso(db, userId, ref),
  };
}

/** Cómo quedó la búsqueda automática de una Ficha que el Anime no tiene. */
const withoutFicha = (result: EmparejamientoResult | undefined): FichaEstado =>
  // Se emparejó sola con una que el Usuario puso en otro Anime: le toca decir cuál es.
  result === undefined ? "pending" : result === "paired" ? "unclear" : result;

function readEpisodios(json: string) {
  const { lastDetectedAt, ...more } = JSON.parse(json) as Record<
    "first" | "last" | "lastDetectedAt",
    number
  >;
  return { ...more, lastDetectedAt: new Date(lastDetectedAt).toISOString() };
}

/** Qué cambia al decir cuál es la Ficha de un Anime en un Sitio, o que ahí no hay ninguna. */
async function planCorreccion(
  db: Db,
  userId: string,
  ref: FichaRef,
  { sitio, chosen }: { sitio: SitioId; chosen: FichaRef | null },
): Promise<Correccion> {
  const [fichas, deElegida] = await Promise.all([
    findFichas(db, userId, ref),
    chosen ? findFichas(db, userId, chosen) : [],
  ]);
  if (!fichas || !deElegida) throw new HTTPException(404);
  const siguen = nonEmpty(fichas.filter((one) => one.sitio !== sitio));
  // Un Anime no se puede quedar sin ninguna.
  if (!siguen) throw new HTTPException(409);
  const isChosen = (one: FichaRef) => chosen !== null && isSameFicha(one, chosen);
  const elegidas = await db
    .select({ sitio: emparejamientoManual.otroSitio, slug: emparejamientoManual.otroSlug })
    .from(emparejamientoManual)
    .where(
      and(
        eq(emparejamientoManual.userId, userId),
        isOfSome(emparejamientoManual, fichas),
        eq(emparejamientoManual.chosen, true),
      ),
    );
  return {
    userId,
    sitio,
    siguen,
    yaElegidas: siguen.filter((one) =>
      elegidas.some(({ sitio, slug }) => sitio === one.sitio && slug === one.slug),
    ),
    quitada: fichas.find((one) => one.sitio === sitio && !isChosen(one)) ?? null,
    elegida: chosen,
    pierden: fichas.some(isChosen) ? null : nonEmpty(deElegida.filter((one) => !isChosen(one))),
  };
}

const nonEmpty = ([first, ...rest]: FichaRef[]): Siguen | null => (first ? [first, ...rest] : null);

/**
 * Si el Usuario sigue el Anime, la Ficha elegida tiene que llegar a su Episodio de inicio o venir con otro.
 * Responde 409 si hace falta elegirlo otra vez, y no se guarda nada.
 */
async function assertStart(
  db: Db,
  { userId, siguen, quitada, elegida, pierden }: Correccion,
  startEpisodio: number | undefined,
) {
  if (!elegida) return;
  // El de la elegida cuenta si se sigue sola: los dos se unen.
  const fichas = [...siguen, ...(quitada ? [quitada] : []), ...(pierden ? [] : [elegida])];
  const [[followed], [found]] = await db.batch([
    db
      .select({ startEpisodio: seguimiento.startEpisodio })
      .from(seguimiento)
      .where(and(eq(seguimiento.userId, userId), isOfSome(seguimiento, fichas)))
      .orderBy(asc(seguimiento.createdAt))
      .limit(1),
    db
      .select({
        last: max(episodio.number),
        lastEntero: sql<number | null>`max(iif(${episodio.special}, null, ${episodio.number}))`,
      })
      .from(episodio)
      .where(isOfFicha(episodio, elegida)),
  ]);
  if (startEpisodio === undefined) {
    if (followed && followed.startEpisodio > (found?.last ?? 0)) throw new HTTPException(409);
  } else if (startEpisodio > nextEpisodio(found?.lastEntero ?? null)) throw new HTTPException(400);
}
