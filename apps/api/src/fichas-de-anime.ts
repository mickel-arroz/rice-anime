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
  type AnyFicha,
  type AnyUsuario,
  anterioresJson,
  bySitio,
  detectedAtOf,
  fichasJson,
  isOfAnime,
  isOfOtraFicha,
  isVisible,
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
import {
  armarGrupos,
  type Decision,
  type Enlace,
  fichasDeGrupos,
  isDuda,
  readVecinas,
  selectVecinas,
} from "./grupos.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { type Activos, isConocido, porVista, type Vista, visibles } from "./vista.ts";

/** Qué Fichas forman un Anime para el Usuario de la sesión, y lo que corrige a mano. Solo le afecta a él. */
export function fichasDeAnimeRoutes({ db, activos, vistas, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const findFichasDeAnime = porVista(vistas, (vista) => prepareFichasDeAnime(db, vista));

  routes.get(fichasDeAnimePath(fichaParams), requireSession, async (c) => {
    const found = await findFichasDeAnime(c.var.vista)(c.var.user.id, readFichaRef(c));
    if (!found) throw new HTTPException(404);
    return c.json<FichasDeAnime>(paraLaApp(c.var, found));
  });

  routes.put(fichaDeAnimePath(fichaParams, ":otro"), requireSession, async (c) => {
    const ref = readFichaRef(c);
    const sitio = readOtroSitio(c);
    const { slug, startEpisodio } = await readBody(c, fichaElegida);
    const chosen = slug === null ? null : { sitio, slug };

    const userId = c.var.user.id;
    const { vista } = c.var;
    const correccion = await planCorreccion(db, activos, userId, ref, { sitio, chosen });
    const [sigue] = visibles(vista, correccion.siguen);
    // Las que quedan son de Sitios que la app no conoce: para ella se quedaría sin ninguna.
    if (!sigue) throw new HTTPException(409);
    await assertStart(db, correccion, startEpisodio);
    const [first, ...rest] = correccionStatements(db, activos, correccion, startEpisodio);
    if (first) await db.batch([first, ...rest]);
    // Desde una de las que siguen: la de la ruta puede ser la que se quitó.
    const saved = await findFichasDeAnime(vista)(userId, sigue);
    if (!saved) throw new HTTPException(404);
    return c.json<FichasDeAnime>(paraLaApp(c.var, saved));
  });

  return routes;
}

/**
 * Una versión anterior busca también en un Sitio apagado, y si no se le dice nada de él cree que la API falló y lo
 * repite. Con esto deja de buscar.
 */
function paraLaApp(
  { vista, isAnterior }: Pick<SessionEnv["Variables"], "vista" | "isAnterior">,
  found: FichasDeAnime,
): FichasDeAnime {
  if (!isAnterior) return found;
  const apagados = vista.apagados.map(
    (sitio): FichaDeAnime => ({ sitio, estado: "missing", ficha: null }),
  );
  return { ...found, sitios: [...found.sitios, ...apagados] };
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

/**
 * Los Episodios de todas las Fichas de un Anime en Sitios que conoce la app, como el JSON que leen `readEpisodios` y
 * `readNoDisponibles`: el último valor dice si está en alguna de las que ve.
 */
const detectadosJson = (vista: Vista, userId: AnyUsuario, ref: AnyFicha) => {
  const isEpisodioConocido = isConocido(vista, episodio.sitio);
  const isEnVista = vista.apagados.length > 0 ? isVisible(vista, episodio, userId, ref) : sql`1`;
  return sql<string>`(
    select json_group_array(json_array(number, detected_at, en_vista)) from (
      select number, min(detected_at) as detected_at, max(en_vista) as en_vista from (
        select ${episodio.number} as number, ${detectedAtOf(userId, episodio, ref)} as detected_at,
            ${isEnVista} as en_vista
          from ${episodio} where ${and(isOfFicha(episodio, ref), isEpisodioConocido)}
        union all
        select ${episodio.number}, ${detectedAtOf(userId, episodio, episodio)}, ${isEnVista}
          from ${episodio} where ${and(isOfOtraFicha(episodio, userId, ref), isEpisodioConocido)}
      ) group by number
    )
  )`;
};

function readNoDisponibles(json: string): number[] | undefined {
  const rows = JSON.parse(json) as [number: number, detectedAt: number, enVista: number][];
  const found = rows.flatMap(([number, , enVista]) => (enVista === 1 ? [] : number));
  return found.length > 0 ? found.sort((a, b) => a - b) : undefined;
}

/**
 * Cómo quedó cada búsqueda de sus Fichas en los demás Sitios. Va aparte porque Drizzle les quita la tabla a las columnas
 * de lo que se elige en una consulta de una sola, y aquí hay dos con los mismos nombres.
 */
const buscadasJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql`select json_group_array(json_object('desde', ${emparejamiento.sitio}, 'sitio', ${emparejamiento.otroSitio},
      'slug', ${emparejamiento.otroSlug}, 'result', ${emparejamiento.result}, 'searchedAt', ${emparejamiento.searchedAt},
      'isOutdated', ${isSearchOutdated(sql.placeholder("oldestSearch"))}))
    from ${ficha} join ${emparejamiento} on ${isOfFicha(emparejamiento, ficha)}
    where ${isOfAnime(ficha, userId, ref)}`;

type FindFichasDeAnime = (userId: string, ref: FichaRef) => Promise<FichasDeAnime | null>;

/**
 * Prepara qué hay de un Anime en cada Sitio: `null` si esa Ficha no está en el Catálogo, o si la
 * app no conoce ningún Sitio del Anime. Es una sola consulta, para
 * que sea un solo viaje a la base, y ya preparada: armarla en cada petición gastaba tanta CPU como leerla.
 */
function prepareFichasDeAnime(db: Db, vista: Vista): FindFichasDeAnime {
  const userId = sql.placeholder("userId");
  const ref = { sitio: sql.placeholder("sitio"), slug: sql.placeholder("slug") };
  const suya = alias(ficha, "suya");
  const find = db
    .select({
      vistas: sql<string>`(select json_group_array(json_object('sitio', ${suya.sitio}, 'slug', ${suya.slug},
          'title', ${suya.title}, 'imageUrl', ${suya.imageUrl}, 'tipo', ${suya.tipo}, 'estado', ${suya.estado},
          'listedCount', ${suya.listedCount}, 'episodios', json(${extremosJson(userId, suya)})))
        from ${ficha} as ${suya} where ${isOfAnime(suya, userId, ref)})`,
      detectados: detectadosJson(vista, userId, ref),
      manuales: sql<string>`(select json_group_array(json_object('otroSitio', ${emparejamientoManual.otroSitio},
          'otroSlug', ${emparejamientoManual.otroSlug}, 'chosen', ${emparejamientoManual.chosen}))
        from ${emparejamientoManual} where ${and(
          eq(emparejamientoManual.userId, userId),
          isOfAnime(emparejamientoManual, userId, ref),
        )})`,
      buscadas: sql<string>`(${buscadasJson(userId, ref)})`,
      anteriores: anterioresJson(userId, ref),
      atraso: atrasoJson(db, vista, userId, ref, sql.placeholder("atrasoLimit")),
    })
    .from(ficha)
    .where(isOfFicha(ficha, ref))
    .prepare();

  return async (userId, ref) => {
    const values = { oldestSearch: oldestSearch(), atrasoLimit: limitNow().getTime() };
    const [found] = await find.all({ ...ref, ...values, userId });
    return found ? toFichasDeAnime(found, vista) : null;
  };
}

/** Lo que se lee de cada Ficha del Anime. */
type Leida = Pick<
  typeof ficha.$inferSelect,
  "sitio" | "slug" | "title" | "imageUrl" | "tipo" | "estado" | "listedCount"
> & { episodios: Record<"first" | "last" | "lastDetectedAt", number> | null };

function toFichasDeAnime(
  found: Record<"vistas" | "detectados" | "manuales" | "buscadas" | "anteriores", string> & {
    atraso: string | null;
  },
  vista: Vista,
): FichasDeAnime | null {
  const todas = (JSON.parse(found.vistas) as Leida[]).sort(bySitio(vista.activos));
  const vistas = visibles(vista, todas);
  if (vistas.length === 0) return null;
  const manuales = JSON.parse(found.manuales) as {
    otroSitio: SitioId;
    otroSlug: string | null;
    chosen: number;
  }[];
  const buscadas = (JSON.parse(found.buscadas) as Buscada[]).filter(({ desde }) =>
    vistas.some(({ sitio }) => sitio === desde),
  );
  const episodios = readEpisodios(found.detectados);

  const isChosenIn = (id: SitioId) =>
    manuales.some(({ otroSitio, chosen }) => otroSitio === id && chosen === 1);
  /** Se emparejó sola con otra de las suyas, sin que el Usuario eligiera ninguna de las dos. */
  const isPairedIn = (id: SitioId) =>
    !isChosenIn(id) &&
    buscadas.some(
      (one) =>
        one.desde === id &&
        !isChosenIn(one.sitio) &&
        vistas.some(({ sitio, slug }) => sitio === one.sitio && slug === one.slug),
    );

  const deSitios = vista.usados.map(({ id }): FichaDeAnime => {
    const leida = vistas.find(({ sitio }) => sitio === id);
    if (!leida) {
      if (isChosenIn(id)) return { sitio: id, estado: "none", ficha: null };
      if (manuales.some(({ otroSitio }) => otroSitio === id))
        return { sitio: id, estado: "unclear", ficha: null };
      const buscada = lastSearch(buscadas.filter(({ sitio }) => sitio === id));
      return {
        ...{ sitio: id, estado: withoutFicha(buscada?.result), ficha: null },
        ...(buscada?.isOutdated === 1 && { isOutdated: true }),
      };
    }
    const { sitio, slug, title, imageUrl, listedCount, episodios } = leida;
    return {
      sitio,
      estado: isChosenIn(id) ? "chosen" : isPairedIn(id) ? "paired" : "own",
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
  const apagadas = todas.filter(({ sitio }) => vista.apagados.includes(sitio));
  return {
    sitios: deSitios,
    ...(apagadas.length > 0 && {
      apagadas: apagadas.map(({ sitio, slug, title }) => ({ sitio, slug, title })),
    }),
    episodios,
    noDisponibles: readNoDisponibles(found.detectados),
    ...saidBy(
      vistas,
      vistas.some(({ episodios }) => episodios !== null),
    ),
    anteriores: readAnteriores(vista, found.anteriores),
    atraso: readAtraso(found.atraso),
  };
}

/** Cómo quedó la búsqueda de una de sus Fichas en otro Sitio. */
interface Buscada {
  desde: SitioId;
  sitio: SitioId;
  slug: string | null;
  result: EmparejamientoResult;
  searchedAt: number;
  isOutdated: number;
}

/** La que cuenta, desde cualquiera de sus Fichas: si alguna se emparejó, esa y, si no, la última. */
const lastSearch = ([first, ...rest]: Buscada[]) =>
  rest.reduce((best, one) => {
    if ((best?.slug === null) !== (one.slug === null)) return one.slug === null ? best : one;
    return best && best.searchedAt >= one.searchedAt ? best : one;
  }, first);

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
  const [fichas, deElegida, vecinas] = await Promise.all([
    findFichas(db, activos, userId, ref),
    chosen ? findFichas(db, activos, userId, chosen) : [],
    selectVecinas(db, seedsOf(userId, chosen ? [ref, chosen] : [ref])),
  ]);
  if (!fichas || !deElegida) throw new HTTPException(404);
  const siguen = nonEmpty(fichas.filter((one) => one.sitio !== sitio));
  // Un Anime no se puede quedar sin ninguna.
  if (!siguen) throw new HTTPException(409);
  const isChosen = (one: FichaRef) => chosen !== null && isSameFicha(one, chosen);
  const quitada = fichas.find((one) => one.sitio === sitio && !isChosen(one)) ?? null;
  const [{ decisiones, enlaces } = { decisiones: [], enlaces: [] }] = readVecinas(vecinas);
  const isFrom = (some: FichaRef[], one: FichaRef) => some.some((other) => isSameFicha(one, other));
  // Las dudas no las dijo nadie: con lo que decide ahora se pueden resolver, y si no, vuelven a quedar.
  const [dudas = [], dichas = []] = [true, false].map((is) =>
    decisiones.filter((one) => isDuda(one) === is),
  );
  const cabe = canJoinWith(dichas, siguen, deElegida, sitio);
  const pierden =
    cabe || fichas.some(isChosen) ? null : nonEmpty(deElegida.filter((one) => !isChosen(one)));

  // La que deja su Anime empieza de cero.
  const seVan = [...(quitada ? [quitada] : []), ...(pierden && chosen ? [chosen] : [])];
  const siguenDichas = dichas.filter((one) => !isFrom(seVan, one));
  const wasChosen = (ref: FichaRef) =>
    decisiones.some(
      (one) =>
        isFrom(fichas, one) &&
        one.chosen &&
        one.otroSitio === ref.sitio &&
        one.otroSlug === ref.slug,
    );
  const nuevas = [
    ...siguen.map((one) => ({
      ...one,
      otroSitio: sitio,
      otroSlug: chosen?.slug ?? null,
      chosen: true,
    })),
    ...(chosen
      ? siguen.map((one) => ({
          ...{ ...chosen, otroSitio: one.sitio, otroSlug: one.slug, chosen: wasChosen(one) },
        }))
      : []),
    ...(pierden ?? []).map((one) => ({ ...one, otroSitio: sitio, otroSlug: null, chosen: true })),
  ];
  const { grupos, guardar } = armarGrupos(siguenDichas, inOrder(enlaces, dudas, seVan), nuevas);
  const [first] = siguen;
  return {
    ...{ userId, siguen, quitada, elegida: chosen, pierden },
    quedan: nonEmpty(grupos.find((grupo) => isFrom(grupo, first)) ?? []) ?? siguen,
    guardar: guardar.map((one) => ({ ...one, userId })),
    fichas: fichasDeGrupos(userId, grupos),
    dudas,
  };
}

/** ¿Cabe entero el Anime de la Ficha elegida en el que se corrige? `sitio` es en el que se elige. */
function canJoinWith(
  decisiones: Decision[],
  siguen: FichaRef[],
  otras: FichaRef[],
  sitio: SitioId,
) {
  const demas = otras.filter((one) => one.sitio !== sitio);
  /** ¿Alguna es del Sitio de una de esas, o ahí se dijo que no hay ninguna? */
  const isBusy = (some: FichaRef[], { sitio }: FichaRef) =>
    some.some((one) => one.sitio === sitio) ||
    decisiones.some(
      (one) =>
        one.otroSitio === sitio &&
        one.otroSlug === null &&
        some.some((other) => isSameFicha(one, other)),
    );
  return !demas.some((one) => isBusy(siguen, one)) && !siguen.some((one) => isBusy(demas, one));
}

/** Primero lo que ya se veía junto, después las dudas y, al final, buscarles otro Anime a las que dejan el suyo. */
const inOrder = (enlaces: Enlace[], dudas: Decision[], seVan: FichaRef[]) => {
  const lugarOf = ([one, other]: Enlace) => {
    if (seVan.some((ref) => isSameFicha(one, ref) || isSameFicha(other, ref))) return 2;
    const isDudosa = (ref: FichaRef, { sitio }: FichaRef) =>
      dudas.some((duda) => isSameFicha(duda, ref) && duda.otroSitio === sitio);
    return isDudosa(one, other) || isDudosa(other, one) ? 1 : 0;
  };
  return enlaces.toSorted((a, b) => lugarOf(a) - lugarOf(b));
};

const seedsOf = (userId: string, refs: FichaRef[]) =>
  sql.join(
    refs.map(({ sitio, slug }) => sql`select ${userId}, ${sitio}, ${slug}`),
    sql` union `,
  );

const nonEmpty = ([first, ...rest]: FichaRef[]): Siguen | null => (first ? [first, ...rest] : null);

/**
 * Si el Usuario sigue el Anime, la Ficha elegida tiene que llegar a su Episodio de inicio o venir con otro.
 * Responde 409 si hace falta elegirlo otra vez, y no se guarda nada.
 */
async function assertStart(
  db: Db,
  { userId, siguen, quedan, quitada, elegida, pierden }: Correccion,
  startEpisodio: number | undefined,
) {
  if (!elegida) return;
  // El de la elegida cuenta si se sigue sola: los dos se unen.
  const fichas = [...(pierden ? siguen : quedan), ...(quitada ? [quitada] : [])];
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
