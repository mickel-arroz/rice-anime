import {
  type AnimeAgregado,
  type AnimeNuevo,
  animeNuevoMs,
  animesNuevosPath,
  type FichaRef,
  fichaKey,
  isSameFicha,
  nameKey,
  sitios,
} from "@rice-anime/shared";
import {
  and,
  asc,
  desc,
  eq,
  gte,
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
  anterioresJson,
  bySitio,
  fichasJson,
  isOfAnime,
  isPrincipalOf,
  readAnteriores,
  readFichas,
  tipoOf,
} from "./anime.ts";
import type { RouteDependencies } from "./auth.ts";
import { publishedMs } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfAnyFicha, isOfFicha } from "./db/de-ficha.ts";
import { animeNuevo, episodio, ficha, seguimiento } from "./db/schema.ts";
import { descarteOf } from "./descartes.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/*
 * Los Animes nuevos: los que un Sitio añadió hace poco y ya tienen algún Episodio. Los escribe la Revisión
 * para todos, y cada Usuario ve los que no sigue ni descartó.
 */

export function animesNuevosRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(animesNuevosPath, requireSession({ db, auth }), async (c) =>
    c.json<AnimeNuevo[]>(await findAnimesNuevos(db, c.var.user.id)),
  );

  return routes;
}

/** No se conoce ningún Episodio de esa Ficha. */
const hasNoEpisodios = (ref: FichaRef | FichaColumns) =>
  sql`not exists (select 1 from ${episodio} where ${isOfFicha(episodio, ref)})`;

/** `ficha` y `anime_nuevo`, con su nombre o con otro. */
type FichaTable = FichaColumns & Record<"listedCount", SQLWrapper>;
type AnimeNuevoTable = FichaColumns & Record<"addedAt" | "emptyAt", SQLWrapper>;

const suyo = alias(episodio, "suyo");
/** Un dato de todos los Episodios que se conocen de la Ficha de una fila. */
const ofEpisodios = (table: FichaColumns, value: SQL) =>
  sql`(select ${value} from ${episodio} as ${suyo} where ${isOfFicha(suyo, table)})`;

/**
 * Cuándo se publicó el primero que se conoce. `null` si no se sabe, porque ya estaba al leer su lista. Uno
 * con un número menor que se publica después, como un especial, no la cambia.
 */
const firstPublishedAt = (table: FichaColumns) =>
  ofEpisodios(
    table,
    sql`case when min(${suyo.number}) = min(case when ${suyo.publishedAt} is not null then ${suyo.number} end)
      then min(${suyo.publishedAt}) end`,
  );

/**
 * El primero que se conoce es el primero que tiene. En los Últimos agregados sale uno cualquiera: si no es
 * el 1, hay que haber leído su lista.
 */
const isFirstKnown = (table: FichaTable) =>
  sql`(coalesce(${table.listedCount}, 0) > 0 or ${ofEpisodios(table, sql`min(${suyo.number})`)} <= 1)`;

/**
 * Desde cuándo es nueva una Ficha de `anime_nuevo`. Cuenta desde que su Sitio la añadió, salvo que la
 * anunciara antes de tener Episodios: si una Revisión la vio sin ninguno, desde que se detectó el primero; si
 * no, desde que se publicó. Uno que llega después con un número menor no la hace nueva otra vez.
 */
const fichaSinceOf = (table: AnimeNuevoTable, suya: FichaTable) => {
  const firstDetectedAt = ofEpisodios(table, sql`min(${suyo.detectedAt})`);
  return sql`case
      when ${table.emptyAt} is not null then coalesce(${firstDetectedAt}, ${table.addedAt})
      when ${isFirstKnown(suya)}
        then max(${table.addedAt}, coalesce(min(${firstPublishedAt(table)}, ${firstDetectedAt}), 0))
      else ${table.addedAt}
    end`;
};

const suya = alias(ficha, "suya");
const nueva = alias(animeNuevo, "nueva");
/**
 * Desde cuándo es nuevo el Anime de una Ficha: la fecha más antigua de las suyas que ya tienen Episodios.
 * La que ningún Sitio trajo como nueva también cuenta, desde el primer Episodio que se le conoce: un Anime
 * que ya estaba no es nuevo porque otro Sitio lo estrene ahora. `null` si ninguna tiene Episodios. La regla
 * está solo aquí y en `fichaSinceOf`.
 */
const sinceOf = (userId: string, ref: FichaColumns) =>
  sql<number | null>`(
    select min(case when ${nueva.addedAt} is null
      then ${ofEpisodios(suya, sql`min(coalesce(${suyo.publishedAt}, ${suyo.detectedAt}))`)}
      else ${fichaSinceOf(nueva, suya)} end)
    from ${ficha} as ${suya} left join ${animeNuevo} as ${nueva} on ${isOfFicha(nueva, suya)}
    where ${and(isOfAnime(suya, userId, ref), not(hasNoEpisodios(suya)))}
  )`;

/** Desde cuándo tiene que contar uno para ser nuevo todavía, con el reloj de la API. */
const oldestSince = () => Date.now() - animeNuevoMs;
const isStillNew = (since: SQLWrapper) => sql`${since} >= ${oldestSince()}`;

/** Sin leer su lista no se sabe si es nuevo, o desde cuándo: lo sería si el primero que se conoce lo es. */
const isUndecided = (table: AnimeNuevoTable, suya: FichaTable) =>
  and(
    isNull(table.emptyAt),
    not(isFirstKnown(suya)),
    sql`${firstPublishedAt(table)} > ${table.addedAt}`,
    isStillNew(firstPublishedAt(table)),
  );

/**
 * Con lo que se compara un título para saber si es el mismo Anime: también los signos con los que termina,
 * que es lo único que cambia entre algunas temporadas ("K-On!" y "K-On!!"). `null` si no tiene ninguna letra.
 */
function seasonKey(title: string) {
  const key = nameKey(title);
  const [marks = ""] = /[^\p{L}\p{N}]*$/u.exec(title.normalize("NFKD")) ?? [];
  return key === "" ? null : `${key} ${marks.replace(/\s/g, "")}`;
}

const principal = alias(ficha, "principal");
/** Los Animes de un Usuario que tienen alguna Ficha que cumpla `isWanted`, cada uno una vez. */
async function findAnimes(db: Db, userId: string, isWanted: SQL | undefined) {
  const isFollowed = sql<number>`exists (select 1 from ${seguimiento}
    where ${and(eq(seguimiento.userId, userId), isOfAnime(seguimiento, userId, principal))})`;
  const rows = await db
    .select({
      ...{ sitio: principal.sitio, slug: principal.slug },
      ...{ title: principal.title, imageUrl: principal.imageUrl },
      fichas: fichasJson(userId, principal),
      anteriores: anterioresJson(userId, principal),
      tipo: tipoOf(userId, principal),
      since: sinceOf(userId, principal),
      isFollowed,
      descarte: descarteOf(userId, principal),
    })
    .from(ficha)
    .innerJoin(principal, isPrincipalOf(principal, userId, ficha))
    .where(isWanted)
    .groupBy(principal.sitio, principal.slug);
  return rows.map(({ fichas, anteriores, isFollowed, ...row }) => ({
    ...row,
    name: seasonKey(row.title),
    isFollowed: isFollowed === 1,
    fichas: readFichas(fichas),
    anteriores: readAnteriores(anteriores) ?? [],
  }));
}

type Anime = Awaited<ReturnType<typeof findAnimes>>[number];

/** Alguna Revisión trajo esa Ficha como nueva, y ella sola todavía lo es. */
const isListedAsNew = () =>
  isOfAnyFicha(
    ficha,
    sql`(select ${nueva.sitio}, ${nueva.slug} from ${animeNuevo} as ${nueva}
      join ${ficha} as ${suya} on ${isOfFicha(suya, nueva)}
      where ${isStillNew(fichaSinceOf(nueva, suya))})`,
  );

/**
 * Las Fichas de los demás Sitios que se llaman como alguno de esos Animes. Las que sobran las quita `twinOf`.
 * SQLite no compara sin acentos ni signos: una con otro slug que solo se diferencie en eso no se encuentra.
 */
const isNamedLike = (animes: Anime[]) =>
  or(
    ...sitios.flatMap(({ id }) => {
      const deOtros = animes.filter(({ sitio }) => sitio !== id);
      if (deOtros.length === 0) return [];
      const slugs = JSON.stringify(deOtros.map(({ slug }) => slug));
      const titles = JSON.stringify(deOtros.map(({ title }) => title));
      return and(
        eq(ficha.sitio, id),
        sql`(${ficha.slug} in (select value from json_each(${slugs}))
          or lower(${ficha.title}) in (select lower(value) from json_each(${titles})))`,
      );
    }),
  );

/** ¿Pueden ser el mismo Anime? Un Sitio no lo tiene dos veces, salvo que el Usuario cambiara una por otra. */
const canBeSame = (a: Anime, b: Anime) => {
  const wasOf = (one: Anime, other: Anime) =>
    one.anteriores.some((ficha) => other.fichas.some((suya) => isSameFicha(ficha, suya)));
  const isShared = a.fichas.some(({ sitio }) => b.fichas.some((suya) => suya.sitio === sitio));
  return !isShared || wasOf(a, b) || wasOf(b, a);
};

/** El que es el mismo Anime sin estar emparejado: el del mismo slug o, si no hay, el único con su título. */
function twinOf(one: Anime, animes: Anime[]) {
  const find = (anime: Anime) => {
    const posibles = animes.filter((other) => other !== anime && canBeSame(anime, other));
    const sameSlug = posibles.find(({ slug }) => slug === anime.slug);
    if (sameSlug) return sameSlug;
    const [first, ...rest] = posibles.filter(({ name }) => name !== null && name === anime.name);
    return rest.length === 0 ? first : undefined;
  };
  const twin = find(one);
  return twin && find(twin) === one ? twin : undefined;
}

/** Los que ve un Usuario, del más nuevo al más antiguo. */
async function findAnimesNuevos(db: Db, userId: string): Promise<AnimeNuevo[]> {
  const listed = await findAnimes(db, userId, isListedAsNew());
  if (listed.length === 0) return [];
  // Los que se llaman igual y no están emparejados: pueden ser el mismo, y ya no ser nuevo, seguirse
  // o estar descartado.
  const parecidos = await findAnimes(db, userId, isNamedLike(listed));
  const animes = [
    ...new Map([...parecidos, ...listed].map((one) => [fichaKey(one), one])).values(),
  ];

  const found = new Map<string, Omit<AnimeNuevo, "since"> & { since: number }>();
  for (const one of listed) {
    const twin = twinOf(one, animes);
    const mismos = (twin ? [one, twin] : [one]).sort(bySitio);
    const [shown = one] = mismos;
    const since = Math.min(...mismos.flatMap(({ since }) => since ?? []));
    // Sin ningún Episodio, `since` es infinito.
    if (!Number.isFinite(since) || since < oldestSince()) continue;
    if (mismos.some(({ isFollowed, descarte }) => isFollowed || descarte === "discarded")) continue;
    const { sitio, slug, title, imageUrl } = shown;
    const fichas = mismos.flatMap(({ fichas }) => fichas).sort(bySitio);
    const tipo = mismos.find(({ tipo }) => tipo !== null)?.tipo ?? undefined;
    const isRestored = mismos.some(({ descarte }) => descarte === "restored");
    found.set(fichaKey(shown), {
      ...{ sitio, slug, title, imageUrl, tipo, fichas, since },
      ...(isRestored && { isRestored }),
    });
  }
  return [...found.values()]
    .sort((a, b) => b.since - a.since || (a.slug < b.slug ? -1 : 1))
    .map((one) => ({ ...one, since: new Date(one.since).toISOString() }));
}

/**
 * Lo que hay que escribir para sumar a los que ya había los que trajo una Revisión, y su Ficha al Catálogo si
 * no estaba. Volver a verlo no cambia desde cuándo es nuevo. Si su Sitio no dice cuándo lo añadió, cuenta desde
 * que se detectó: ahora, salvo que ya se le conociera algún Episodio.
 */
export function animesAgregadosStatements(db: Db, agregados: AnimeAgregado[], now: Date) {
  // Como un solo JSON y con las columnas en el orden de su tabla, igual que los Últimos agregados.
  const rows = sql`json_each(${JSON.stringify(
    agregados.map((one) => ({
      ...one,
      addedAt: publishedMs(one.addedAt, now),
    })),
  )})`;
  const detectedAt = ofEpisodios(
    { sitio: sql`value ->> 'sitio'`, slug: sql`value ->> 'slug'` },
    sql`min(${suyo.detectedAt})`,
  );
  return [
    db
      .insert(ficha)
      .select(
        sql`select value ->> 'sitio', value ->> 'slug', value ->> 'title', value ->> 'imageUrl', null,
            ${now.getTime()}, null, null, null, null, null, value ->> 'tipo', null
          from ${rows} where true`,
      )
      .onConflictDoUpdate({
        target: [ficha.sitio, ficha.slug],
        // Lo que la lista no trae no borra lo guardado, y la carátula de la Ficha manda sobre la suya.
        set: {
          imageUrl: sql`coalesce(${ficha.imageUrl}, excluded.image_url)`,
          tipo: sql`coalesce(excluded.tipo, ${ficha.tipo})`,
        },
      }),
    db
      .insert(animeNuevo)
      .select(
        sql`select value ->> 'sitio', value ->> 'slug',
            coalesce(value ->> 'addedAt', ${detectedAt}, ${now.getTime()}), ${now.getTime()}, null
          from ${rows} where true`,
      )
      .onConflictDoUpdate({
        target: [animeNuevo.sitio, animeNuevo.slug],
        set: { listedAt: sql`excluded.listed_at` },
      }),
  ] as const;
}

/**
 * Anota que una Revisión leyó esa Ficha y su lista estaba vacía. Si ya se le conoce algún Episodio no se vio
 * sin ellos: es la lista, que todavía no lo trae.
 */
export const markEmpty = (db: Db, ref: FichaRef) =>
  db
    .update(animeNuevo)
    .set({ emptyAt: new Date() })
    .where(and(isOfFicha(animeNuevo, ref), isNull(animeNuevo.emptyAt), hasNoEpisodios(ref)));

/**
 * Las Fichas que hay que leer: de los que se subieron desde esa hora, las que no tienen ningún Episodio y las
 * de los que se van a mostrar sin su carátula o su tipo; de cualquiera, también si ya no está en la lista, las que hacen
 * falta para saber desde cuándo es nuevo.
 */
export const findPorLeer = (db: Db, listedSince: Date) =>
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
      or(
        and(
          gte(animeNuevo.listedAt, listedSince),
          or(
            hasNoEpisodios(animeNuevo),
            and(
              isStillNew(fichaSinceOf(animeNuevo, ficha)),
              // El tipo, una sola vez: puede que su Sitio no lo diga, o que use uno que no se conoce.
              or(isNull(ficha.imageUrl), and(isNull(ficha.tipo), isNull(ficha.revisedAt))),
            ),
          ),
        ),
        isUndecided(animeNuevo, ficha),
      ),
    )
    // Si se corta, que falten los menos nuevos.
    .orderBy(desc(animeNuevo.addedAt), asc(ficha.slug));
