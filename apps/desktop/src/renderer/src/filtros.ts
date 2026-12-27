import type { EstadoDeAnime, Seguimiento, TipoDeAnime } from "@rice-anime/shared";

/** Lo marcado en un grupo de opciones: pasa el que sea cualquiera de ellas. Sin ninguna, pasan todos. */
export type Marcados<T> = readonly T[];

/** Los de "Estoy viendo"; los de la búsqueda, en `filtro-busqueda.ts`. No se recuerdan al cerrar la app. */
export interface Filtros {
  tipo: Marcados<TipoDeAnime>;
  estado: Marcados<EstadoDeAnime>;
}

export const sinFiltros: Filtros = { tipo: [], estado: [] };

/** Marca una opción o, si ya lo estaba, la quita. */
export const toggled = <T>(marcados: Marcados<T>, one: T): Marcados<T> =>
  marcados.includes(one) ? marcados.filter((other) => other !== one) : [...marcados, one];

/** Lo que no se sabe no pasa un filtro de eso. */
export const passes = <T>(marcados: Marcados<T>, value: T | null | undefined) =>
  marcados.length === 0 || (value != null && marcados.includes(value));

export const countOfFiltros = ({ tipo, estado }: Filtros) => tipo.length + estado.length;

/** Los que pasan los filtros, en el orden en que estaban. */
export const filtrar = <Anime extends Partial<Pick<Seguimiento, "tipo" | "estado">>>(
  animes: Anime[],
  { tipo, estado }: Filtros,
) => animes.filter((anime) => passes(tipo, anime.tipo) && passes(estado, anime.estado));
