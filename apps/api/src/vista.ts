import {
  type FichaRef,
  isActivo,
  type Sitio,
  type SitioId,
  sitiosConocidos,
} from "@rice-anime/shared";
import { type SQL, type SQLWrapper, sql } from "drizzle-orm";

/*
 * Qué Fichas de un Anime se enseñan a una app. La regla está solo aquí, para SQLite (`soloVisibles`) y para lo que ya
 * se leyó (`visibles`), y son la misma. Vale para lo que se muestra: lo guardado de un Anime, como su Seguimiento, su
 * Visto o sus Descargas, se busca siempre con todas sus Fichas.
 *
 * - Las de un Sitio que la app no conoce, nunca. Rechazaría la respuesta entera.
 * - Las de un Sitio apagado, solo si el Anime no tiene ninguna de uno que se use: así sigue en su lista, con lo guardado.
 *
 * Un Anime sin ninguna Ficha visible no se le manda.
 *
 * Lo que no es de ningún Usuario, como los Últimos agregados, los Animes nuevos y lo que se lee en los Sitios, sale solo
 * de los que se usan (`isUsado`).
 */

/** Los Sitios que se usan, por prioridad. */
export type Activos = readonly Sitio[];

/** Los Sitios, como los ve una app. */
export interface Vista {
  /** Todos los que se usan, los conozca o no: el orden es el mismo para todas. */
  activos: Activos;
  /** Los que se usan y conoce. */
  usados: Activos;
  /** Los que conoce y no se usan. */
  apagados: readonly SitioId[];
  /** Los que no conoce. */
  ocultos: readonly SitioId[];
}

/** La de una app que conoce esos Sitios. */
export function createVista(activos: Activos, conocidos: readonly SitioId[]): Vista {
  const usados = activos.filter(({ id }) => conocidos.includes(id));
  return {
    activos,
    usados,
    apagados: conocidos.filter((id) => !isActivo(activos, id)),
    ocultos: sitiosConocidos.map(({ id }) => id).filter((id) => !conocidos.includes(id)),
  };
}

/** Las Fichas que se enseñan, de todas las de un Anime. */
export function visibles<T extends Pick<FichaRef, "sitio">>(
  { apagados, ocultos }: Vista,
  fichas: T[],
): T[] {
  const conocidas = fichas.filter(({ sitio }) => !ocultos.includes(sitio));
  const usadas = conocidas.filter(({ sitio }) => !apagados.includes(sitio));
  return usadas.length > 0 ? usadas : conocidas;
}

/** Las de Sitios apagados que no se enseñan. `undefined` si no hay ninguna. */
export function apagadasOf<T extends FichaRef>(vista: Vista, fichas: T[]): FichaRef[] | undefined {
  const vistas = visibles(vista, fichas);
  const found = fichas.filter((one) => vista.apagados.includes(one.sitio) && !vistas.includes(one));
  return found.length > 0 ? found.map(({ sitio, slug }) => ({ sitio, slug })) : undefined;
}

/** ¿Hay algo que quitar? Casi nunca: la app de ahora conoce todos, y están todos activos. */
export const hasFiltro = ({ apagados, ocultos }: Vista) =>
  apagados.length > 0 || ocultos.length > 0;

/** ¿Es de un Sitio que la app conoce? `undefined` si los conoce todos. */
export const isConocido = ({ ocultos }: Vista, sitio: SQLWrapper) =>
  ocultos.length > 0 ? sql`${sitio} not in ${listOf(ocultos)}` : undefined;

/** ¿Es de un Sitio que se usa, y que la app conoce? `undefined` si lo son todos. */
export function isUsado({ apagados, ocultos }: Vista, sitio: SQLWrapper) {
  const fuera = [...apagados, ...ocultos];
  return fuera.length > 0 ? sql`${sitio} not in ${listOf(fuera)}` : undefined;
}

/** Lo mismo que `visibles`. `fichas` es una consulta con el Sitio y el slug de todas las de un solo Anime. */
export function soloVisibles(vista: Vista, fichas: SQL): SQL {
  const { apagados } = vista;
  const conocido = isConocido(vista, sql`sitio`) ?? sql`true`;
  if (apagados.length === 0) return sql`(select sitio, slug from ${fichas} where ${conocido})`;
  return sql`(select sitio, slug from (
    select sitio, slug, sitio in ${listOf(apagados)} as apagado,
      min(sitio in ${listOf(apagados)}) over () as todos
    from ${fichas} where ${conocido}
  ) where apagado = todos)`;
}

// Escritos en la consulta y no como huecos: SQLite ve que son fijos. Salen de `sitiosConocidos`, no de la petición.
const listOf = (ids: readonly SitioId[]) => sql.raw(`(${ids.map((id) => `'${id}'`).join()})`);

/** Las vistas de una API, una por cada lista de Sitios que dicen las apps. Son pocas: solo cuentan los conocidos. */
export function createVistas(activos: Activos) {
  const known = new Map<string, Vista>();
  return (conocidos: readonly SitioId[]) => {
    const key = conocidos.join();
    const vista = known.get(key) ?? createVista(activos, conocidos);
    known.set(key, vista);
    return vista;
  };
}

/**
 * Prepara algo una sola vez para cada vista. Las de `ya`, al arrancar: en una petición, Workers solo da 10 ms de CPU.
 */
export function porVista<T>(ya: readonly Vista[], prepare: (vista: Vista) => T) {
  const prepared = new Map(ya.map((vista) => [vista, prepare(vista)]));
  return (vista: Vista): T => {
    const found = prepared.get(vista) ?? prepare(vista);
    prepared.set(vista, found);
    return found;
  };
}
