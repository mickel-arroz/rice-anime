import { isSameTitle, type Seguimiento, sitioRespaldo } from "@rice-anime/shared";
import type { AnimeEncontrado, PaginaDeBusqueda, SitioReading } from "../../shared/sitios.ts";

/**
 * Si ese resultado solo está en jkanime, según la misma búsqueda en AnimeAV1. Sin saberlo seguro, no:
 * si no se leyó, o si le quedan páginas por cargar.
 */
export function isSoloEnRespaldo(
  { sitio, slug, title }: AnimeEncontrado,
  enPrincipal: SitioReading<PaginaDeBusqueda> | null,
) {
  if (sitio !== sitioRespaldo.id || enPrincipal?.status !== "read") return false;
  const { animes, nextPage } = enPrincipal.value;
  if (nextPage !== null) return false;
  return !animes.some((other) => other.slug === slug || isSameTitle(other.title, title));
}

/** El texto de la etiqueta de los que solo están allí. */
export const soloEnRespaldo = `Solo en ${sitioRespaldo.name}`;

/**
 * Lo mismo de un Anime que quizá sigue. De ese lo sabe la API, que ya lo buscó; si todavía no, vale lo que
 * dijo la búsqueda, a no ser que ya tenga otra Ficha.
 */
export const isSoloEnRespaldoSeguido = (
  seguimiento: Pick<Seguimiento, "fichas" | "isSoloEnRespaldo"> | undefined,
  isInSearch: boolean,
) =>
  seguimiento
    ? seguimiento.isSoloEnRespaldo || (isInSearch && seguimiento.fichas.length === 1)
    : isInSearch;
