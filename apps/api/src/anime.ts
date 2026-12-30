import {
  type EstadoDeAnime,
  type FichaAnterior,
  type FichaRef,
  nameKey,
  type SitioId,
  sitiosConocidos,
  type TipoDeAnime,
} from "@rice-anime/shared";
import {
  and,
  eq,
  gte,
  isNotNull,
  isNull,
  not,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { type FichaColumns, isOfAnyFicha, isOfFicha } from "./db/de-ficha.ts";
import {
  emparejamiento,
  emparejamientoManual,
  episodio,
  ficha,
  fichaAnterior,
  seguimiento,
  visto,
} from "./db/schema.ts";
import {
  type Activos,
  apagadasOf,
  hasFiltro,
  isConocido,
  soloVisibles,
  type Vista,
  visibles,
} from "./vista.ts";

/*
 * Un Anime es un grupo de Fichas emparejadas, con una por Sitio como máximo (ADR 0009). Todo lo que se pregunta de
 * un Anime, y no de una sola Ficha, pasa por aquí: es el único sitio que sabe qué Fichas van juntas. Quién escribe
 * los emparejamientos está en `emparejamiento.ts` y `correccion.ts`, y cómo quedan los grupos, en `grupos.ts`. Cada
 * Usuario puede tener los suyos, así que siempre se dice de quién es.
 *
 * Lo guardado de un Anime se busca con todas sus Fichas (`isOfAnime`), y lo que se muestra de él, solo con las que
 * tocan (`isVisibleOfAnime` y `vista.ts`). Hasta dónde llega se cuenta también con las de Sitios apagados
 * (`isConocidaOfAnime`), sin decir de cuáles es.
 */

export type AnyFicha = FichaRef | FichaColumns;
/** Un Usuario, o la columna de otra tabla que dice cuál. */
export type AnyUsuario = string | SQLWrapper;

const manual = emparejamientoManual;
const otroManual = alias(manual, "otro_manual");
/** El Usuario ya decidió a mano sobre alguna de las dos Fichas de un emparejamiento automático. */
const isDecided = (userId: AnyUsuario) => {
  const { sitio, slug, otroSitio, otroSlug } = emparejamiento;
  const isFrom = (from: FichaColumns, sitio: SQLWrapper) =>
    and(isOfFicha(otroManual, from), eq(otroManual.otroSitio, sitio));
  return sql`exists (
    select 1 from ${manual} as ${otroManual} where ${and(
      eq(otroManual.userId, userId),
      or(isFrom({ sitio, slug }, otroSitio), isFrom({ sitio: otroSitio, slug: otroSlug }, sitio)),
    )}
  )`;
};

/** Las Fichas que un Usuario ve emparejadas con las que cumplen `isWanted`: su Sitio y su slug. */
const emparejadasCon = (userId: AnyUsuario, isWanted: (table: FichaColumns) => SQL | undefined) =>
  sql`select ${manual.otroSitio} as sitio, ${manual.otroSlug} as slug from ${manual}
      where ${and(eq(manual.userId, userId), isWanted(manual), isNotNull(manual.otroSlug))}
    union all
    select ${emparejamiento.otroSitio}, ${emparejamiento.otroSlug} from ${emparejamiento}
      where ${and(
        isWanted(emparejamiento),
        isNotNull(emparejamiento.otroSlug),
        not(isDecided(userId)),
      )}`;

/**
 * El único lugar del que salen las Fichas de un Anime: `propias` y las que van con ellas. Un paso basta, porque cada
 * una está guardada con todas las de su grupo (`grupos.ts`). Lo que haya que dejar fuera se quita después, con el
 * grupo ya completo: una Ficha que no se ve sigue uniendo a las demás.
 */
const fichasDe = (
  userId: AnyUsuario,
  isWanted: (table: FichaColumns) => SQL | undefined,
  propias?: SQL,
) => {
  const emparejadas = emparejadasCon(userId, isWanted);
  return sql`(select sitio, slug from (${propias ? sql`${propias} union all ${emparejadas}` : emparejadas}))`;
};

/** Todas las del Anime de una Ficha, también ella. */
const fichasOf = (userId: AnyUsuario, ref: AnyFicha) =>
  fichasDe(
    userId,
    (table) => isOfFicha(table, ref),
    sql`select ${ref.sitio} as sitio, ${ref.slug} as slug`,
  );

/** ¿La fila es de alguna Ficha del Anime de esa Ficha? */
export const isOfAnime = (table: FichaColumns, userId: AnyUsuario, ref: AnyFicha) =>
  // Con el `union` directamente en el `in`, SQLite no usa la clave de la tabla y la recorre entera.
  isOfAnyFicha(table, fichasOf(userId, ref));

/** ¿La fila es de una de las Fichas del Anime que ve la app? */
export const isVisibleOfAnime = (
  vista: Vista,
  table: FichaColumns,
  userId: AnyUsuario,
  ref: AnyFicha,
) =>
  hasFiltro(vista)
    ? isOfAnyFicha(table, soloVisibles(vista, fichasOf(userId, ref)))
    : isOfAnime(table, userId, ref);

/**
 * ¿La fila es de una de las Fichas del Anime en Sitios que la app conoce, se usen o no? Para lo que ya se sabía de él:
 * apagar un Sitio no lo hace retroceder.
 */
export const isConocidaOfAnime = (vista: Vista, ...one: [FichaColumns, AnyUsuario, AnyFicha]) =>
  isVisibleOfAnime({ ...vista, apagados: [] }, ...one);

/** ¿La app ve la Ficha de la fila? `ref` es una cualquiera de su Anime. `undefined` si ve todas. */
export const isVisible = (
  vista: Vista,
  table: FichaColumns,
  userId: AnyUsuario,
  ref: AnyFicha = table,
) =>
  vista.apagados.length > 0
    ? isVisibleOfAnime(vista, table, userId, ref)
    : isConocido(vista, table.sitio);

/** ¿La fila es de otra Ficha del mismo Anime? */
export const isOfOtraFicha = (table: FichaColumns, userId: AnyUsuario, ref: AnyFicha) =>
  isOfAnyFicha(
    table,
    fichasDe(userId, (one) => isOfFicha(one, ref)),
  );

/** ¿La fila es de alguna Ficha de esos Animes? `refs` es una consulta como la de `isOfAnyFicha`. */
export const isOfAnyAnime = (table: FichaColumns, userId: AnyUsuario, refs: SQLWrapper) =>
  isOfAnyFicha(
    table,
    fichasDe(userId, (one) => isOfAnyFicha(one, refs), sql`select * from ${refs}`),
  );

const isManualIn = (sitio: SitioId, userId: AnyUsuario, ref: AnyFicha) =>
  and(eq(manual.userId, userId), isOfFicha(manual, ref), eq(manual.otroSitio, sitio));

/** ¿El Usuario ya decidió a mano qué Ficha tiene ese Anime en ese Sitio, o que ninguna? */
export const isDecidedIn = (sitio: SitioId, userId: AnyUsuario, ref: AnyFicha) =>
  sql`exists (select 1 from ${manual} where ${isManualIn(sitio, userId, ref)})`;

/** Los Sitios en los que ya lo decidió, como un JSON. */
export const sitiosDecididosJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql<string>`(select json_group_array(${manual.otroSitio}) from ${manual}
    where ${and(eq(manual.userId, userId), isOfAnime(manual, userId, ref))})`;

/** Los Sitios en los que ya se buscó y no se emparejó, o en los que el Usuario dijo que no está, como un JSON que lee `readBuscadoEn`. */
export const buscadoEnJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql<string>`(select json_group_array(distinct sitio) from (
    select ${emparejamiento.otroSitio} as sitio from ${emparejamiento}
      where ${and(isNull(emparejamiento.otroSlug), isOfAnime(emparejamiento, userId, ref))}
    union all select ${manual.otroSitio} from ${manual}
      where ${and(eq(manual.userId, userId), isNull(manual.otroSlug), isOfAnime(manual, userId, ref))}
  ))`;

/** ¿El Anime no está en ese Sitio? Lo dijo el Usuario o, si no hay nada decidido, se buscó y no estaba. */
const isMissingIn = (sitio: SitioId, userId: AnyUsuario, ref: AnyFicha) =>
  sql`coalesce(
    (select ${manual.otroSlug} is null and ${manual.chosen} from ${manual} where ${isManualIn(sitio, userId, ref)}),
    exists (select 1 from ${emparejamiento} where ${and(
      isOfFicha(emparejamiento, ref),
      eq(emparejamiento.otroSitio, sitio),
      eq(emparejamiento.result, "missing"),
    )})
  )`;

/**
 * Todos los conocidos, en el orden en que se usan. Los que no están activos van detrás: de ellos puede haber datos
 * guardados, y sin un lugar SQLite los pondría delante.
 */
const enOrden = (activos: Activos): SitioId[] => [
  ...new Set([...activos, ...sitiosConocidos].map(({ id }) => id)),
];

/** Los activos que van detrás de ese Sitio. Detrás de uno que no está activo van todos. */
export const siguientesA = (activos: Activos, sitio: SitioId): SitioId[] =>
  activos.slice(activos.findIndex(({ id }) => id === sitio) + 1).map(({ id }) => id);

/**
 * ¿Se sabe que el Anime de un Seguimiento está en un solo Sitio, y no es el primero? Hay que haberlo buscado en todos
 * los demás activos.
 */
export const isSoloEnRespaldoOf = (
  { usados }: Vista,
  userId: AnyUsuario,
  ref: typeof seguimiento,
) => {
  const [primero, ...demas] = usados.map(({ id }) => id);
  if (!primero) return sql<number>`false`;
  // Con `case` y no con `and`: así los demás solo se miran si no está en el primero, que es raro.
  const isInOther = demas.map(
    (sitio) => sql`when ${ref.sitio} <> ${sitio} and not ${isMissingIn(sitio, userId, ref)} then 0`,
  );
  return sql<number>`case when not ${isMissingIn(primero, userId, ref)} then 0
    ${sql.join(isInOther, sql` `)} else 1 end`;
};

/** El lugar de un Sitio en el orden en que se usan. */
export const sitioOrder = (activos: Activos, sitio: SQLWrapper) =>
  sql`case ${sitio} ${sql.join(
    enOrden(activos).map((id, index) => sql`when ${id} then ${index}`),
    sql` `,
  )} end`;

const otraFicha = alias(ficha, "otra_ficha");
/**
 * La fila de la Ficha con la que se muestra un Anime: la del primer Sitio que lo tiene. Ninguna, si la app no conoce
 * ninguno.
 */
export const isPrincipalOf = (vista: Vista, table: SQLWrapper, userId: AnyUsuario, ref: AnyFicha) =>
  sql`${table}.rowid = (
    select ${otraFicha}.rowid from ${ficha} as ${otraFicha} where ${and(
      isOfAnime(otraFicha, userId, ref),
      // Los apagados ya van detrás.
      isConocido(vista, otraFicha.sitio),
    )}
    order by ${sitioOrder(vista.activos, otraFicha.sitio)} limit 1
  )`;

const suFicha = alias(ficha, "su_ficha");
/**
 * El estado de un Anime: el de su Ficha del primer Sitio que lo dice, o `null` si ninguna. Sin ningún Episodio no ha
 * comenzado, diga lo que diga su Sitio.
 */
export const estadoOf = (vista: Vista, userId: AnyUsuario, ref: AnyFicha) =>
  sql<EstadoDeAnime | null>`iif(
    exists (select 1 from ${episodio} where ${isVisibleOfAnime(vista, episodio, userId, ref)}),
    (select ${suFicha.estado} from ${ficha} as ${suFicha}
      where ${isVisibleOfAnime(vista, suFicha, userId, ref)} and ${suFicha.estado} is not null
      order by ${sitioOrder(vista.activos, suFicha.sitio)} limit 1),
    null
  )`;

/** El tipo de un Anime: el de su Ficha del primer Sitio que lo dice, o `null` si ninguna. */
export const tipoOf = (vista: Vista, userId: AnyUsuario, ref: AnyFicha) =>
  sql<TipoDeAnime | null>`(
    select ${suFicha.tipo} from ${ficha} as ${suFicha}
    where ${isVisibleOfAnime(vista, suFicha, userId, ref)} and ${suFicha.tipo} is not null
    order by ${sitioOrder(vista.activos, suFicha.sitio)} limit 1
  )`;

const otroSeguimiento = alias(seguimiento, "otro_seguimiento");
/**
 * La fila del Seguimiento de un Anime. Si el Usuario seguía dos de sus Fichas antes de que se
 * emparejaran, es el más antiguo.
 */
export const isSeguimientoOf = (activos: Activos, userId: AnyUsuario, ref: AnyFicha) =>
  sql`${seguimiento}.rowid = (
    select ${otroSeguimiento}.rowid from ${seguimiento} as ${otroSeguimiento}
    where ${otroSeguimiento.userId} = ${userId} and ${isOfAnime(otroSeguimiento, userId, ref)}
    order by ${otroSeguimiento.createdAt}, ${sitioOrder(activos, otroSeguimiento.sitio)} limit 1
  )`;

const otroVisto = alias(visto, "otro_visto");
/**
 * La fila del Visto de un Anime. Si el Usuario marcó dos de sus Fichas antes de que se emparejaran, es el que
 * calificó más tarde.
 */
export const isVistoOf = (activos: Activos, userId: AnyUsuario, ref: AnyFicha) =>
  sql`${visto}.rowid = (
    select ${otroVisto}.rowid from ${visto} as ${otroVisto}
    where ${otroVisto.userId} = ${userId} and ${isOfAnime(otroVisto, userId, ref)}
    order by ${otroVisto.ratedAt} desc, ${sitioOrder(activos, otroVisto.sitio)} limit 1
  )`;
/**
 * El Visto que guarda el Seguimiento con el que volvería un Anime: de los que cumplen `isWanted`, el que se seguía
 * desde antes. No tiene por qué ser el de `isVistoOf`.
 */
export const isVistoQueGuarda = (
  activos: Activos,
  table: SQLWrapper,
  isWanted: (table: typeof visto) => SQL | undefined,
) =>
  sql`${table}.rowid = (
    select ${otroVisto}.rowid from ${visto} as ${otroVisto}
    where ${and(isWanted(otroVisto as unknown as typeof visto), isNotNull(otroVisto.followedAt))}
    order by ${otroVisto.followedAt}, ${sitioOrder(activos, otroVisto.sitio)} limit 1
  )`;

const otroEpisodio = alias(episodio, "otro_episodio");
/** La primera fecha de un Episodio con ese número o uno mayor, entre los que cumplen `isWanted`. */
const firstDetectedAt = (number: SQLWrapper, isWanted: SQLWrapper) =>
  sql`(select ${otroEpisodio.detectedAt} from ${episodio} as ${otroEpisodio}
    where ${isWanted} and ${otroEpisodio.number} >= ${number}
    order by ${otroEpisodio.number} limit 1)`;
/**
 * Cuándo se detectó un Episodio de un Anime: la fecha más antigua entre sus Fichas. Los números que no
 * superan el último que ya se conocía por otra Ficha cuentan como detectados, aunque ella no los tenga. La app lo
 * repite en `withEarliestDates` con lo que acaba de leer: cambian a la vez.
 *
 * `ref` es su Ficha: si ya se sabe cuál es, mejor que las columnas de su fila, que la buscarían con cada Episodio.
 */
export const detectedAtOf = (
  userId: AnyUsuario,
  { number, detectedAt }: typeof episodio,
  ref: AnyFicha,
) => {
  const deOtras = isOfOtraFicha(otroEpisodio, userId, ref);
  // Las que quitó: solo para los que ya estaban al quitarlas, que no son nuevos por eso.
  const deAnteriores = isOfAnyFicha(
    otroEpisodio,
    sql`(select ${fichaAnterior.otroSitio}, ${fichaAnterior.otroSlug} from ${fichaAnterior}
      where ${and(
        eq(fichaAnterior.userId, userId),
        isOfFicha(fichaAnterior, ref),
        gte(fichaAnterior.removedAt, detectedAt),
      )})`,
  );
  return sql<number>`min(
    ${detectedAt},
    coalesce(${firstDetectedAt(number, deOtras)}, ${detectedAt}),
    coalesce(${firstDetectedAt(number, deAnteriores)}, ${detectedAt})
  )`;
};

/**
 * Cuándo salió un Episodio de un Anime: la fecha más antigua entre sus Fichas. `null` si en alguna ya estaba, sin
 * saberse desde cuándo: que otro Sitio lo añada después no lo hace reciente.
 */
export const publishedAtOf = (userId: AnyUsuario, { sitio, slug, number }: typeof episodio) => sql<
  number | null
>`(
  select case when count(*) = count(${otroEpisodio.publishedAt}) then min(${otroEpisodio.publishedAt}) end
  from ${episodio} as ${otroEpisodio}
  where ${and(isOfAnime(otroEpisodio, userId, { sitio, slug }), eq(otroEpisodio.number, number))}
)`;

/** Las Fichas del Anime de una Ficha, como un JSON que lee `readFichas`. */
export const fichasJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql<string>`(select json_group_array(json_object('sitio', de.sitio, 'slug', de.slug))
    from ${fichasOf(userId, ref)} as de)`;

/** Las Fichas de `fichasJson` con el tipo y el estado que dice cada una, como un JSON que lee `readFichasConEtiquetas`. */
export const fichasConEtiquetasJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql<string>`(select json_group_array(json_object(
      'sitio', de.sitio, 'slug', de.slug, 'tipo', ${suFicha.tipo}, 'estado', ${suFicha.estado},
      'hasEpisodios', exists (select 1 from ${episodio} where ${isOfFicha(episodio, suFicha)})
    )) from ${fichasOf(userId, ref)} as de
    join ${ficha} as ${suFicha} on ${suFicha.sitio} = de.sitio and ${suFicha.slug} = de.slug)`;

/** Una Ficha, con lo que ella sola dice de su Anime. */
interface FichaConDatos extends FichaRef {
  title: string;
  imageUrl: string | null;
  tipo: TipoDeAnime | null;
  estado: EstadoDeAnime | null;
  /** Los números de los Episodios que se le conocen. */
  numbers: number[];
  /** Cuántos tenía su lista al leerla, o `null` si no se ha leído. */
  listedCount: number | null;
}

/**
 * Lo de `fichasJson` con los datos de cada una, como un JSON que lee `readFichasConDatos`. Para una lista de
 * Animes gasta mucho menos que buscar otra vez sus Fichas para cada dato.
 */
export const fichasConDatosJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql<string>`(select json_group_array(json_object(
      'sitio', de.sitio, 'slug', de.slug, 'tipo', ${suFicha.tipo}, 'estado', ${suFicha.estado},
      'title', ${suFicha.title}, 'imageUrl', ${suFicha.imageUrl}, 'listedCount', ${suFicha.listedCount}, 'numbers', json((select json_group_array(${episodio.number}) from ${episodio}
        where ${isOfFicha(episodio, suFicha)}))
    )) from ${fichasOf(userId, ref)} as de
    join ${ficha} as ${suFicha} on ${suFicha.sitio} = de.sitio and ${suFicha.slug} = de.slug)`;

/** Las que el Usuario quitó de él, como un JSON que lee `readAnteriores`. */
export const anterioresJson = (userId: AnyUsuario, ref: AnyFicha) =>
  sql<string>`(select json_group_array(json_object('sitio', ${fichaAnterior.otroSitio},
      'slug', ${fichaAnterior.otroSlug}, 'removedAt', ${fichaAnterior.removedAt}))
    from ${fichaAnterior} where ${and(eq(fichaAnterior.userId, userId), isOfFicha(fichaAnterior, ref))})`;

/** Las que conoce la app. `undefined` si no quitó ninguna. */
export function readAnteriores(vista: Vista, json: string): FichaAnterior[] | undefined {
  const rows = (JSON.parse(json) as (FichaRef & { removedAt: number })[]).filter(
    ({ sitio }) => !vista.ocultos.includes(sitio),
  );
  if (rows.length === 0) return undefined;
  return rows.map((row) => ({ ...row, removedAt: new Date(row.removedAt).toISOString() }));
}

/** Los que se usan, por orden. `undefined` si no hay ninguno. */
export function readBuscadoEn({ usados }: Vista, json: string): SitioId[] | undefined {
  const buscados = JSON.parse(json) as SitioId[];
  const found = usados.map(({ id }) => id).filter((id) => buscados.includes(id));
  return found.length > 0 ? found : undefined;
}

/** Compara por el orden de los Sitios. */
export function bySitio(activos: Activos) {
  const orden = enOrden(activos);
  return (a: Pick<FichaRef, "sitio">, b: Pick<FichaRef, "sitio">) =>
    orden.indexOf(a.sitio) - orden.indexOf(b.sitio);
}
/** Todas, en el orden de los Sitios. */
export const readFichas = (activos: Activos, json: string) =>
  (JSON.parse(json) as FichaRef[]).sort(bySitio(activos));

export const readFichasConDatos = (activos: Activos, json: string) =>
  (JSON.parse(json) as FichaConDatos[]).sort(bySitio(activos));

/** Las Fichas de un Anime que ve la app, en el orden de los Sitios, las que no por estar apagadas, y lo que dicen de él: su tipo y su estado. */
export function readFichasConEtiquetas(vista: Vista, json: string) {
  type Row = Pick<FichaConDatos, "sitio" | "slug" | "tipo" | "estado"> & { hasEpisodios: number };
  const todas = (JSON.parse(json) as Row[]).sort(bySitio(vista.activos));
  const rows = visibles(vista, todas);
  return {
    apagadas: apagadasOf(vista, todas),
    fichas: rows.map(({ sitio, slug }) => ({ sitio, slug })),
    ...saidBy(
      rows,
      rows.some(({ hasEpisodios }) => hasEpisodios === 1),
    ),
  };
}

/** El tipo y el estado de un Anime por sus Fichas, ya en orden: los de la primera que los dice, como `estadoOf`. */
export function saidBy(fichas: Pick<FichaConDatos, "tipo" | "estado">[], hasEpisodios: boolean) {
  const said = <K extends "tipo" | "estado">(name: K) =>
    fichas.find((one) => one[name] !== null)?.[name] ?? undefined;
  return { tipo: said("tipo"), estado: hasEpisodios ? said("estado") : undefined };
}

/**
 * Lo que se sabe de un Anime por sus Fichas, en el orden de los Sitios: el tipo y el estado, con las reglas de
 * `saidBy`, y cuántos Episodios tiene. El que está en varias cuenta una vez. Si no se ha leído la
 * lista de ninguna, no se sabe cuántos son: solo los que salieron en los Últimos agregados.
 */
export function datosOf(
  fichas: Pick<FichaConDatos, "tipo" | "estado" | "numbers" | "listedCount">[],
) {
  const episodioCount = new Set(fichas.flatMap(({ numbers }) => numbers)).size;
  return {
    ...saidBy(fichas, episodioCount > 0),
    episodioCount: fichas.some(({ listedCount }) => listedCount !== null)
      ? episodioCount
      : undefined,
  };
}

/**
 * Con lo que se compara un título para saber si es el mismo Anime: también los signos con los que termina,
 * que es lo único que cambia entre algunas temporadas ("K-On!" y "K-On!!"). `null` si no tiene ninguna letra.
 */
export function seasonKey(title: string) {
  const key = nameKey(title);
  const [marks = ""] = /[^\p{L}\p{N}]*$/u.exec(title.normalize("NFKD")) ?? [];
  return key === "" ? null : `${key} ${marks.replace(/\s/g, "")}`;
}

interface AnimeVisto extends FichaRef {
  /** Su título, como `seasonKey`. */
  name: string | null;
  fichas: FichaRef[];
  /** Los Sitios de `sitiosDecididosJson`. */
  decididos: SitioId[];
}

/**
 * Junta los que parecen el mismo Anime en Sitios distintos, aunque no estén emparejados: de cada uno, sus iguales y
 * él, en el orden de los Sitios. Es solo para no enseñarlo dos veces: no mira la numeración, que de uno recién
 * añadido puede no saberse, y no empareja nada (ADR 0009). Un Sitio no tiene dos veces el mismo, y lo que el Usuario
 * decidió a mano manda.
 */
export function juntarIguales<T extends AnimeVisto>(activos: Activos, animes: T[]): Map<T, T[]> {
  const bySlug = Map.groupBy(animes, ({ slug }) => slug);
  const byName = Map.groupBy(animes, ({ name }) => name);
  const isIn = (sitio: SitioId, { fichas }: T) => fichas.some((one) => one.sitio === sitio);
  const isFree = (anime: T, other: T) =>
    other.fichas.every(({ sitio }) => !anime.decididos.includes(sitio) && !isIn(sitio, anime));
  const canJoin = (anime: T, other: T) => isFree(anime, other) && isFree(other, anime);

  /** El que parece el mismo en ese Sitio: el de su slug o, si no hay, el de su título. En la duda, ninguno. */
  const find = (anime: T, sitio: SitioId) => {
    const posibles = (iguales: T[] = []) =>
      iguales.filter((other) => isIn(sitio, other) && canJoin(anime, other));
    const sameSlug = posibles(bySlug.get(anime.slug));
    const [first, ...rest] =
      sameSlug.length > 0 || anime.name === null ? sameSlug : posibles(byName.get(anime.name));
    return rest.length === 0 ? first : undefined;
  };

  const porSuSitio = bySitio(activos);
  const grupos = new Map(animes.map((one) => [one, [one]]));
  // Siempre en el mismo orden: si no caben todos en un grupo, mandan los del primer Sitio.
  for (const one of animes.toSorted((a, b) => porSuSitio(a, b) || (a.slug < b.slug ? -1 : 1))) {
    for (const sitio of enOrden(activos)) {
      const igual = find(one, sitio);
      if (!igual || !one.fichas.every((own) => find(igual, own.sitio) === one)) continue;
      const [suyos = [], otros = []] = [grupos.get(one), grupos.get(igual)];
      // También con los que ya se juntaron por medio de otro.
      if (!suyos.every((a) => otros.every((b) => canJoin(a, b)))) continue;
      const juntos = [...suyos, ...otros].sort(porSuSitio);
      for (const cada of juntos) grupos.set(cada, juntos);
    }
  }
  return grupos;
}
