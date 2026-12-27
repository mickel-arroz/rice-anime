import type { EstadoDeAnime, Seguimiento, TipoDeAnime } from "@rice-anime/shared";

/** Lo marcado en un grupo de opciones: pasa el que sea cualquiera de ellas. Sin ninguna, pasan todos. */
export type Marcados<T> = ReadonlySet<T>;

/** Los de "Estoy viendo". No se recuerdan al cerrar la app. */
export interface Filtros {
  tipo: Marcados<TipoDeAnime>;
  estado: Marcados<EstadoDeAnime>;
}

export const sinFiltros: Filtros = { tipo: new Set(), estado: new Set() };

/** Marca una opción o, si ya lo estaba, la quita. */
export function toggled<T>(marcados: Marcados<T>, one: T): Marcados<T> {
  const next = new Set(marcados);
  if (!next.delete(one)) next.add(one);
  return next;
}

/** Lo que no se sabe no pasa un filtro de eso. */
export const passes = <T>(marcados: Marcados<T>, value: T | undefined) =>
  marcados.size === 0 || (value !== undefined && marcados.has(value));

export const countOfFiltros = ({ tipo, estado }: Filtros) => tipo.size + estado.size;

/** Los que pasan los filtros, en el orden en que estaban. */
export const filtrar = <Anime extends Partial<Pick<Seguimiento, "tipo" | "estado">>>(
  animes: Anime[],
  { tipo, estado }: Filtros,
) => animes.filter((anime) => passes(tipo, anime.tipo) && passes(estado, anime.estado));
