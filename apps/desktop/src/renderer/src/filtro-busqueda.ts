import type { TipoDeAnime } from "@rice-anime/shared";
import type { AnimeEncontrado } from "../../shared/sitios.ts";
import { type Marcados, passes } from "./filtros.ts";

/** Cuáles se ven, según si el Usuario los sigue. */
export type Sigo = "all" | "following" | "not-following";

/** Qué resultados de una búsqueda se ven. */
export interface FiltroBusqueda {
  sigo: Sigo;
  /** Basta con que sea de uno. Sin ninguno, de cualquiera. */
  tipos: Marcados<TipoDeAnime>;
}

export const sinFiltro: FiltroBusqueda = { sigo: "all", tipos: [] };

/** Los filtros puestos. */
export const countActivos = ({ sigo, tipos }: FiltroBusqueda) =>
  tipos.length + (sigo === "all" ? 0 : 1);

/** Si se ve. Uno del que no se sabe el Tipo no pasa un filtro de eso. */
export function pasaFiltro(
  { sigo, tipos }: FiltroBusqueda,
  { tipo }: Pick<AnimeEncontrado, "tipo">,
  isFollowed: boolean,
) {
  if (sigo !== "all" && isFollowed !== (sigo === "following")) return false;
  return passes(tipos, tipo);
}
