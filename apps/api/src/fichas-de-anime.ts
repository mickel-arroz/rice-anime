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
} from "@rice-anime/shared";
import { and, asc, eq, max, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  type Activos,
  type AnyFicha,
  type AnyUsuario,
  anterioresJson,
  bySitio,
  detectedAtOf,
  fichasJson,
  isOfAnime,
  isOfOtraFicha,
  readAnteriores,
  readFichas,
  saidBy,
} from "./anime.ts";
import { atrasoJson, limitNow, readAtraso } from "./atraso.ts";
import { readBody } from "./body.ts";
import { fichaParams, readEpisodios, readFichaRef, readOtroSitio } from "./catalogo.ts";
import { type Correccion, correccionStatements, type Siguen } from "./correccion.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfFicha, isOfSome } from "./db/de-ficha.ts";
import { emparejamiento, emparejamientoManual, episodio, ficha, seguimiento } from "./db/schema.ts";
import { isSearchOutdated, oldestSearch } from "./emparejamiento.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";

/** Qué Fichas forman un Anime para el Usuario de la sesión, y lo que corrige a mano. Solo le afecta a él. */
export function fichasDeAnimeRoutes({ db, activos, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const findFichasDeAnime = prepareFichasDeAnime(db, activos);

  routes.get(fichasDeAnimePath(fichaParams), requireSession, async (c) => {
    const found = await findFichasDeAnime(c.var.user.id, readFichaRef(c));
    if (!found) throw new HTTPException(404);
    return c.json<FichasDeAnime>(found);
  });

  routes.put(fichaDeAnimePath(fichaParams, ":otro"), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const sitio = readOtroSitio(c);
    const { slug, startEpisodio } = await readBody(c, fichaElegida);
    const chosen = slug === null ? null : { sitio, slug };

    const userId = c.var.user.id;
    const correccion = await planCorreccion(db, activos, userId, ref, { sitio, chosen });
    await assertStart(db, correccion, startEpisodio);
    const [first, ...rest] = correccionStatements(db, activos, correccion, startEpisodio);
    if (first) await db.batch([first, ...rest]);
    // Desde una de las que siguen: la de la ruta puede ser la que se quitó.
    const saved = await findFichasDeAnime(userId, correccion.siguen[0]);
    if (!saved) throw new HTTPException(404);
    return c.json<FichasDeAnime>(saved);
  });

  return routes;
}

/** Las Fichas de un Anime, en el orden de los Sitios. `null` si esa no está en el Catálogo. */
async function findFichas(
  db: Db,
  activos: Activos,
  userId: string,
  ref: FichaRef,
): Promise<FichaRef[] | null> {
  const [found] = await db
    .select({ fichas: fichasJson(userId, ref) })
    .from(ficha)
    .where(isOfFicha(ficha, ref));
  return found ? readFichas(activos, found.fichas) : null;
}

const primerEpisodio = alias(episodio, "primer_episodio");
/** El menor y el mayor de los Episodios de una fila de `ficha`, como un JSON. */
const extremosJson = (userId: AnyUsuario, table: FichaColumns) =>
  sql<string | null>`(
    select json_object(
      'first', (select min(${primerEpisodio.number}) from ${episodio} as ${primerEpisodio}
        where ${isOfFicha(primerEpisodio, table)}),
      'last', ${episodio.number}, 'lastDetectedAt', ${detectedAtOf(userId, episodio, episodio)}
    ) from ${episodio} where ${isOfFicha(episodio, table)} order by ${episodio.number} desc limit 1
  )`;

/** Los Episodios de todas las Fichas de un Anime, como el JSON que lee `readEpisodios`. */
const detectadosJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql<string>`(
    select json_group_array(json_array(number, detected_at)) from (
      select number, min(detected_at) as detected_at from (
        select ${episodio.number} as number, ${detectedAtOf(userId, episodio, ref)} as detected_at
          from ${episodio} where ${isOfFicha(episodio, ref)}
        union all
        select ${episodio.number}, ${detectedAtOf(userId, episodio, episodio)}
          from ${episodio} where ${isOfOtraFicha(episodio, userId, ref)}
      ) group by number
    )
  )`;

type FindFichasDeAnime = (userId: string, ref: FichaRef) => Promise<FichasDeAnime | null>;

/**
 * Prepara qué hay de un Anime en cada Sitio: `null` si esa Ficha no está en el Catálogo. Es una sola consulta, para
 * que sea un solo viaje a la base, y ya preparada: armarla en cada petición gastaba tanta CPU como leerla.
 */
function prepareFichasDeAnime(db: Db, activos: Activos): FindFichasDeAnime {
  const userId = sql.placeholder("userId");
  const ref = { sitio: sql.placeholder("sitio"), slug: sql.placeholder("slug") };
  const vista = alias(ficha, "vista");
  const find = db
    .select({
      vistas: sql<string>`(select json_group_array(json_object('sitio', ${vista.sitio}, 'slug', ${vista.slug},
          'title', ${vista.title}, 'imageUrl', ${vista.imageUrl}, 'tipo', ${vista.tipo}, 'estado', ${vista.estado},
          'listedCount', ${vista.listedCount}, 'episodios', json(${extremosJson(userId, vista)})))
        from ${ficha} as ${vista} where ${isOfAnime(vista, userId, ref)})`,
      detectados: detectadosJson(userId, ref),
      manuales: sql<string>`(select json_group_array(json_object('otroSitio', ${emparejamientoManual.otroSitio},
          'chosen', ${emparejamientoManual.chosen}))
        from ${emparejamientoManual} where ${and(
          eq(emparejamientoManual.userId, userId),
          isOfAnime(emparejamientoManual, userId, ref),
        )})`,
      buscadas: sql<string>`(select json_group_array(json_object('sitio', ${emparejamiento.otroSitio},
          'result', ${emparejamiento.result}, 'isOutdated', ${isSearchOutdated(sql.placeholder("oldestSearch"))}))
        from ${emparejamiento} where ${isOfFicha(emparejamiento, ref)})`,
      anteriores: anterioresJson(userId, ref),
      atraso: atrasoJson(db, activos, userId, ref, sql.placeholder("atrasoLimit")),
    })
    .from(ficha)
    .where(isOfFicha(ficha, ref))
    .prepare();

  return async (userId, ref) => {
    const values = { oldestSearch: oldestSearch(), atrasoLimit: limitNow().getTime() };
    const [found] = await find.all({ ...ref, ...values, userId });
    return found ? toFichasDeAnime(found, activos) : null;
  };
}

/** Lo que se lee de cada Ficha del Anime. */
type Vista = Pick<
  typeof ficha.$inferSelect,
  "sitio" | "slug" | "title" | "imageUrl" | "tipo" | "estado" | "listedCount"
> & { episodios: Record<"first" | "last" | "lastDetectedAt", number> | null };

function toFichasDeAnime(
  found: Record<"vistas" | "detectados" | "manuales" | "buscadas" | "anteriores", string> & {
    atraso: string | null;
  },
  activos: Activos,
): FichasDeAnime {
  const vistas = (JSON.parse(found.vistas) as Vista[]).sort(bySitio(activos));
  const manuales = JSON.parse(found.manuales) as { otroSitio: SitioId; chosen: number }[];
  const buscadas = JSON.parse(found.buscadas) as {
    sitio: SitioId;
    result: EmparejamientoResult;
    isOutdated: number;
  }[];
  const episodios = readEpisodios(found.detectados);

  const deSitios = activos.map(({ id }): FichaDeAnime => {
    const vista = vistas.find(({ sitio }) => sitio === id);
    const decided = manuales.filter(({ otroSitio }) => otroSitio === id);
    if (!vista) {
      if (decided.length > 0) return { sitio: id, estado: "none", ficha: null };
      const buscada = buscadas.find(({ sitio }) => sitio === id);
      return {
        ...{ sitio: id, estado: withoutFicha(buscada?.result), ficha: null },
        ...(buscada?.isOutdated === 1 && { isOutdated: true }),
      };
    }
    const isChosen = decided.some(({ chosen }) => chosen === 1);
    const isPaired = vistas.length > 1 && decided.length === 0;
    const { sitio, slug, title, imageUrl, listedCount, episodios } = vista;
    return {
      sitio,
      estado: isChosen ? "chosen" : isPaired ? "paired" : "own",
      ficha: {
        ...{ slug, title, imageUrl },
        isListed: listedCount !== null,
        episodios: episodios && {
          ...episodios,
          lastDetectedAt: new Date(episodios.lastDetectedAt).toISOString(),
        },
      },
    };
  });
  return {
    sitios: deSitios,
    episodios,
    ...saidBy(vistas, episodios.length > 0),
    anteriores: readAnteriores(found.anteriores),
    atraso: readAtraso(found.atraso),
  };
}

/** Cómo quedó la búsqueda automática de una Ficha que el Anime no tiene. */
const withoutFicha = (result: EmparejamientoResult | undefined): FichaEstado =>
  // Se emparejó sola con una que el Usuario puso en otro Anime: le toca decir cuál es.
  result === undefined ? "pending" : result === "paired" ? "unclear" : result;

/** Qué cambia al decir cuál es la Ficha de un Anime en un Sitio, o que ahí no hay ninguna. */
async function planCorreccion(
  db: Db,
  activos: Activos,
  userId: string,
  ref: FichaRef,
  { sitio, chosen }: { sitio: SitioId; chosen: FichaRef | null },
): Promise<Correccion> {
  const [fichas, deElegida] = await Promise.all([
    findFichas(db, activos, userId, ref),
    chosen ? findFichas(db, activos, userId, chosen) : [],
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
