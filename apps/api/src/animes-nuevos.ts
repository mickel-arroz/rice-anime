import {
  type Alta,
  type AnimeNuevo,
  animeNuevoMs,
  animesNuevosPath,
  fichaKey,
  type SitioId,
  sitiosConocidos,
} from "@rice-anime/shared";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  not,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import {
  type AnyUsuario,
  bySitio,
  datosOf,
  fichasConDatosJson,
  isOfAnime,
  isPrincipalOf,
  juntarIguales,
  readFichasConDatos,
  seasonKey,
  sitiosDecididosJson,
} from "./anime.ts";
import { hasNoEpisodios, publishedMs } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfAnyFicha, isOfFicha } from "./db/de-ficha.ts";
import { animeNuevo, episodio, ficha, seguimiento } from "./db/schema.ts";
import { descarteOf } from "./descartes.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { type Activos, createVista, isUsado, type Vista } from "./vista.ts";

/*
 * Los Animes nuevos: los que un Sitio añadió hace poco y ya tienen algún Episodio. Los escribe la Revisión
 * para todos, y cada Usuario ve los que no sigue ni descartó.
 */

export function animesNuevosRoutes({ db, activos, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();
  const findAnimesNuevos = prepareAnimesNuevos(db, activos);

  routes.get(animesNuevosPath, requireSession, async (c) =>
    c.json<AnimeNuevo[]>(await findAnimesNuevos(c.var.vista, c.var.user.id)),
  );

  return routes;
}

/** `ficha` y `anime_nuevo`, con su nombre o con otro. */
type FichaTable = FichaColumns & Record<"listedCount", SQLWrapper>;
type AltaTable = FichaColumns & Record<"addedAt" | "emptyAt", SQLWrapper>;

const suEpisodio = alias(episodio, "su_episodio");
/** Un dato de todos los Episodios que se conocen de la Ficha de una fila. */
const ofEpisodios = (table: FichaColumns, value: SQL) =>
  sql`(select ${value} from ${episodio} as ${suEpisodio} where ${isOfFicha(suEpisodio, table)})`;

/**
 * Cuándo se publicó el primero que se conoce. `null` si no se sabe, porque ya estaba al leer su lista. Uno
 * con un número menor que se publica después, como un especial, no la cambia.
 */
const firstPublishedAt = (table: FichaColumns) =>
  ofEpisodios(
    table,
    sql`case when min(${suEpisodio.number}) = min(case when ${suEpisodio.publishedAt} is not null then ${suEpisodio.number} end)
      then min(${suEpisodio.publishedAt}) end`,
  );

/**
 * El primero que se conoce es el primero que tiene. En los Últimos agregados sale uno cualquiera: si no es
 * el 1, hay que haber leído su lista.
 */
const isFirstKnown = (table: FichaTable) =>
  sql`(coalesce(${table.listedCount}, 0) > 0 or ${ofEpisodios(table, sql`min(${suEpisodio.number})`)} <= 1)`;

/**
 * Desde cuándo es nueva una Ficha de `anime_nuevo`. Cuenta desde que su Sitio la añadió, salvo que la
 * anunciara antes de tener Episodios: si una Revisión la vio sin ninguno, desde que se detectó el primero; si
 * no, desde que se publicó. Uno que llega después con un número menor no la hace nueva otra vez.
 */
const fichaSinceOf = (alta: AltaTable, fichaTable: FichaTable) => {
  const firstDetectedAt = ofEpisodios(alta, sql`min(${suEpisodio.detectedAt})`);
  return sql`case
      when ${alta.emptyAt} is not null then coalesce(${firstDetectedAt}, ${alta.addedAt})
      when ${isFirstKnown(fichaTable)}
        then max(${alta.addedAt}, coalesce(min(${firstPublishedAt(alta)}, ${firstDetectedAt}), 0))
      else ${alta.addedAt}
    end`;
};

const suFicha = alias(ficha, "ficha_del_anime");
const suAlta = alias(animeNuevo, "su_alta");
/**
 * Desde cuándo es nuevo el Anime de una Ficha: la fecha más antigua de las suyas que ya tienen Episodios.
 * La que ningún Sitio trajo como nueva también cuenta, desde el primer Episodio que se le conoce: un Anime
 * que ya estaba no es nuevo porque otro Sitio lo añada ahora. `null` si ninguna tiene Episodios. La regla
 * está solo aquí y en `fichaSinceOf`.
 */
const sinceOf = (userId: AnyUsuario, ref: FichaColumns) =>
  sql<number | null>`(
    select min(case when ${suAlta.addedAt} is null
      then ${ofEpisodios(suFicha, sql`min(coalesce(${suEpisodio.publishedAt}, ${suEpisodio.detectedAt}))`)}
      else ${fichaSinceOf(suAlta, suFicha)} end)
    from ${ficha} as ${suFicha} left join ${animeNuevo} as ${suAlta} on ${isOfFicha(suAlta, suFicha)}
    where ${and(isOfAnime(suFicha, userId, ref), not(hasNoEpisodios(suFicha)))}
  )`;

/** Desde cuándo tiene que contar uno para ser nuevo todavía, con el reloj de la API. */
const oldestSince = () => Date.now() - animeNuevoMs;
const isStillNew = (since: SQLWrapper, oldest: number | SQLWrapper = oldestSince()) =>
  sql`${since} >= ${oldest}`;

/** Sin leer su lista no se sabe si es nuevo, o desde cuándo: lo sería si el primero que se conoce lo es. */
const isUndecided = (alta: AltaTable, fichaTable: FichaTable) =>
  and(
    isNull(alta.emptyAt),
    not(isFirstKnown(fichaTable)),
    sql`${firstPublishedAt(alta)} > ${alta.addedAt}`,
    isStillNew(firstPublishedAt(alta)),
  );

const principal = alias(ficha, "principal");
/**
 * Prepara la consulta de los Animes de un Usuario que tienen alguna Ficha que cumpla `isWanted`, cada uno una
 * vez. `values` son los huecos de `isWanted`.
 */
function prepareAnimes(db: Db, todas: Vista, isWanted: SQL | undefined) {
  const userId = sql.placeholder("userId");
  const isFollowed = sql<number>`exists (select 1 from ${seguimiento}
    where ${and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, userId, principal))})`;
  const animes = db
    .select({
      ...{ sitio: principal.sitio, slug: principal.slug },
      title: principal.title,
      fichas: fichasConDatosJson(userId, principal),
      decididos: sitiosDecididosJson(userId, principal),
      since: sinceOf(userId, principal),
      isFollowed,
      descarte: descarteOf(userId, principal),
    })
    .from(ficha)
    .innerJoin(principal, isPrincipalOf(todas, principal, userId, ficha))
    .where(isWanted)
    .groupBy(principal.sitio, principal.slug)
    .prepare();
  return async (userId: string, values: Record<string, unknown>) =>
    (await animes.all({ ...values, userId })).map(({ fichas, decididos, isFollowed, ...row }) => ({
      ...row,
      name: seasonKey(row.title),
      isFollowed: isFollowed === 1,
      fichas: readFichasConDatos(todas.activos, fichas),
      decididos: JSON.parse(decididos) as SitioId[],
    }));
}

type Anime = Awaited<ReturnType<ReturnType<typeof prepareAnimes>>>[number];

/** Alguna Revisión trajo esa Ficha como nueva, y ella sola todavía lo es. */
const isListedAsNew = isOfAnyFicha(
  ficha,
  sql`(select ${suAlta.sitio}, ${suAlta.slug} from ${animeNuevo} as ${suAlta}
      join ${ficha} as ${suFicha} on ${isOfFicha(suFicha, suAlta)}
      where ${isStillNew(fichaSinceOf(suAlta, suFicha), sql.placeholder("oldest"))})`,
);

/**
 * Prepara las Fichas de un Sitio que se llaman como alguno de esos Animes, que se muestran con la de otro. Las
 * que sobran las quita `juntarIguales`. SQLite no compara sin acentos ni signos: una con otro slug que solo se
 * diferencie en eso no se encuentra.
 */
function prepareNamedLike(db: Db, todas: Vista, sitio: SitioId) {
  // Por separado: con un `or`, SQLite recorre todas las del Sitio en vez de usar el índice de cada una.
  const find = prepareAnimes(
    db,
    todas,
    sql`${ficha}.rowid in (
      select ${suFicha}.rowid from ${ficha} as ${suFicha} where ${eq(suFicha.sitio, sitio)}
        and ${suFicha.slug} in (select value from json_each(${sql.placeholder("slugs")}))
      union all
      select ${suFicha}.rowid from ${ficha} as ${suFicha} where ${eq(suFicha.sitio, sitio)}
        and lower(${suFicha.title}) in (select lower(value) from json_each(${sql.placeholder("titles")}))
    )`,
  );
  return async (userId: string, animes: Anime[]) => {
    const deOtros = animes.filter((one) => one.sitio !== sitio);
    if (deOtros.length === 0) return [];
    return find(userId, {
      slugs: JSON.stringify(deOtros.map(({ slug }) => slug)),
      titles: JSON.stringify(deOtros.map(({ title }) => title)),
    });
  };
}

/**
 * Los que ve un Usuario, del más nuevo al más antiguo. Si es nuevo, y si ya lo sigue o lo descartó, se decide con todas
 * sus Fichas; lo que se enseña sale solo de los Sitios que se usan y la app conoce.
 */
function prepareAnimesNuevos(db: Db, activos: Activos) {
  // Una sola para todas las apps: lo que no ve cada una se quita al final.
  const todas = createVista(
    activos,
    sitiosConocidos.map(({ id }) => id),
  );
  const findListed = prepareAnimes(db, todas, isListedAsNew);
  // También los de un Sitio apagado: el Anime que ya estaba en él, o que se sigue de él, no es nuevo.
  const namedLike = sitiosConocidos.map(({ id }) => prepareNamedLike(db, todas, id));
  const porSuSitio = bySitio(activos);

  return async (vista: Vista, userId: string): Promise<AnimeNuevo[]> => {
    const isDeUsado = (sitio: SitioId) => vista.usados.some(({ id }) => id === sitio);
    const oldest = oldestSince();
    const listed = await findListed(userId, { oldest });
    if (listed.length === 0) return [];
    // Los que se llaman igual y no están emparejados: pueden ser el mismo, y ya no ser nuevo, seguirse
    // o estar descartado.
    const parecidos = await Promise.all(namedLike.map((find) => find(userId, listed)));
    const animes = [
      ...new Map([...parecidos.flat(), ...listed].map((one) => [fichaKey(one), one])).values(),
    ];

    const found = new Map<string, Omit<AnimeNuevo, "since"> & { since: number }>();
    const iguales = juntarIguales(activos, animes);
    for (const one of listed) {
      const mismos = iguales.get(one) ?? [one];
      const since = Math.min(...mismos.flatMap(({ since }) => since ?? []));
      // Sin ningún Episodio, `since` es infinito.
      if (!Number.isFinite(since) || since < oldest) continue;
      if (mismos.some(({ isFollowed, descarte }) => isFollowed || descarte === "discarded"))
        continue;
      const fichas = mismos
        .flatMap(({ fichas }) => fichas)
        .filter(({ sitio }) => isDeUsado(sitio))
        .sort(porSuSitio);
      const [shown] = fichas;
      if (!shown) continue;
      const { sitio, slug, title, imageUrl } = shown;
      const isRestored = mismos.some(({ descarte }) => descarte === "restored");
      found.set(fichaKey(shown), {
        ...{ sitio, slug, title, imageUrl, since, ...datosOf(fichas) },
        fichas: fichas.map(({ sitio, slug }) => ({ sitio, slug })),
        ...(isRestored && { isRestored }),
      });
    }
    return [...found.values()]
      .sort((a, b) => b.since - a.since || (a.slug < b.slug ? -1 : 1))
      .map((one) => ({ ...one, since: new Date(one.since).toISOString() }));
  };
}

/**
 * Suma a los que ya había los que trajo una Revisión, con su Ficha ya en el Catálogo. Volver a verlo no cambia
 * desde cuándo es nuevo. Si su Sitio no dice cuándo lo añadió, cuenta desde que se detectó: ahora, salvo que ya
 * se le conociera algún Episodio.
 */
export function insertAltas(db: Db, altas: Alta[], now: Date) {
  // Como un solo JSON y con las columnas en el orden de su tabla, igual que los Últimos agregados.
  const rows = sql`json_each(${JSON.stringify(
    altas.map((one) => ({
      ...one,
      addedAt: publishedMs(one.addedAt, now),
    })),
  )})`;
  const detectedAt = ofEpisodios(
    { sitio: sql`value ->> 'sitio'`, slug: sql`value ->> 'slug'` },
    sql`min(${suEpisodio.detectedAt})`,
  );
  return db
    .insert(animeNuevo)
    .select(
      sql`select value ->> 'sitio', value ->> 'slug',
          coalesce(value ->> 'addedAt', ${detectedAt}, ${now.getTime()}), ${now.getTime()}, null
        from ${rows} where true`,
    )
    .onConflictDoUpdate({
      target: [animeNuevo.sitio, animeNuevo.slug],
      set: { listedAt: sql`excluded.listed_at` },
    });
}

/**
 * Las Fichas que hay que leer: de los que se subieron desde esa hora, las que no tienen ningún Episodio y las
 * de los que se van a mostrar sin su carátula, su tipo, su estado o cuántos Episodios tienen; de cualquiera,
 * también si ya no está en la lista, las que hacen falta para saber desde cuándo es nuevo.
 */
export const findPorLeer = (db: Db, vista: Vista, listedSince: Date) =>
  db
    .select({
      ...{ sitio: ficha.sitio, slug: ficha.slug },
      ...{ listedCount: ficha.listedCount, listedLast: ficha.listedLast },
      ...{ expectedNumber: ficha.expectedNumber, expectedAt: ficha.expectedAt },
      revisedAt: ficha.revisedAt,
    })
    .from(animeNuevo)
    .innerJoin(ficha, isOfFicha(ficha, animeNuevo))
    .where(
      and(
        isUsado(vista, animeNuevo.sitio),
        or(
          and(
            gte(animeNuevo.listedAt, listedSince),
            or(
              hasNoEpisodios(animeNuevo),
              and(
                isStillNew(fichaSinceOf(animeNuevo, ficha)),
                // Lo demás que dice su card, una sola vez: puede que su Sitio no lo diga, o que use uno que no se conoce.
                or(
                  isNull(ficha.imageUrl),
                  and(
                    isNull(ficha.revisedAt),
                    or(
                      isNull(ficha.tipo),
                      // Por esto solo no se visita un Sitio que puede pedir una verificación.
                      and(
                        inArray(
                          ficha.sitio,
                          vista.activos.filter(({ isLibre }) => isLibre).map(({ id }) => id),
                        ),
                        or(isNull(ficha.estado), isNull(ficha.listedCount)),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          isUndecided(animeNuevo, ficha),
        ),
      ),
    )
    // Si se corta, que falten los menos nuevos.
    .orderBy(desc(animeNuevo.addedAt), asc(ficha.slug));
