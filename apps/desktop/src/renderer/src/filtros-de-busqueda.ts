import type { TipoDeAnime } from "@rice-anime/shared";
import type { AnimeEncontrado } from "../../shared/sitios.ts";
import { type Marcados, passes } from "./filtros.ts";

/** Cuáles se ven, según si el Usuario los sigue. */
export type Sigo = "all" | "following" | "not-following";

/** Qué resultados de una búsqueda se ven. */
export interface FiltrosDeBusqueda {
  sigo: Sigo;
  /** Basta con que sea de uno. Sin ninguno, de cualquiera. */
  tipos: Marcados<TipoDeAnime>;
}

export const sinFiltrosDeBusqueda: FiltrosDeBusqueda = { sigo: "all", tipos: [] };

/** Cuántos hay puestos. */
export const countOfFiltrosDeBusqueda = ({ sigo, tipos }: FiltrosDeBusqueda) =>
  tipos.length + (sigo === "all" ? 0 : 1);

/** Si se ve. Uno del que no se sabe el Tipo no pasa un filtro de eso. */
export function pasaFiltrosDeBusqueda(
  { sigo, tipos }: FiltrosDeBusqueda,
  { tipo }: Pick<AnimeEncontrado, "tipo">,
  isFollowed: boolean,
) {
  if (sigo !== "all" && isFollowed !== (sigo === "following")) return false;
  return passes(tipos, tipo);
}
