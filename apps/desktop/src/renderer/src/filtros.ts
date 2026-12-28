import type { EstadoDeAnime, Seguimiento, TipoDeAnime } from "@rice-anime/shared";

/** Lo marcado en un grupo de opciones: pasa el que sea cualquiera de ellas. Sin ninguna, pasan todos. */
export type Marcados<T> = readonly T[];

/** Los de "Estoy viendo"; los de la búsqueda, en `filtros-de-busqueda.ts`. No se recuerdan al cerrar la app. */
export interface Filtros {
  tipos: Marcados<TipoDeAnime>;
  estados: Marcados<EstadoDeAnime>;
}

export const sinFiltros: Filtros = { tipos: [], estados: [] };

/** Marca una opción o, si ya lo estaba, la quita. */
export const toggled = <T>(marcados: Marcados<T>, one: T): Marcados<T> =>
  marcados.includes(one) ? marcados.filter((other) => other !== one) : [...marcados, one];

/** Lo que no se sabe no pasa un filtro de eso. */
export const passes = <T>(marcados: Marcados<T>, value: T | null | undefined) =>
  marcados.length === 0 || (value != null && marcados.includes(value));

export const countOfFiltros = ({ tipos, estados }: Filtros) => tipos.length + estados.length;

/** Los que pasan los filtros, en el orden en que estaban. */
export const filtrar = <Anime extends Partial<Pick<Seguimiento, "tipo" | "estado">>>(
  animes: Anime[],
  { tipos, estados }: Filtros,
) => animes.filter((anime) => passes(tipos, anime.tipo) && passes(estados, anime.estado));
