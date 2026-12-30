import { isSameTitle, type Seguimiento, type Sitio } from "@rice-anime/shared";
import type { AnimeEncontrado } from "../../shared/sitios.ts";
import type { AnimeSearch } from "./busqueda.ts";

/**
 * Si ese resultado solo está en su Sitio, que es de respaldo, según la misma búsqueda en los demás activos. Sin
 * saberlo seguro, no: si alguno no se leyó, o si le quedan páginas por cargar.
 */
export function isSoloEnRespaldo(
  { sitio, slug, title }: AnimeEncontrado,
  lecturas: AnimeSearch["lecturas"],
  activos: readonly Sitio[],
) {
  if (activos.findIndex(({ id }) => id === sitio) < 1) return false;
  return activos.every(({ id }) => {
    if (id === sitio) return true;
    const lectura = lecturas[id];
    if (lectura?.status !== "read" || lectura.value.nextPage !== null) return false;
    return !lectura.value.animes.some(
      (other) => other.slug === slug || isSameTitle(other.title, title),
    );
  });
}

/**
 * Lo mismo de un Anime que quizá sigue. De ese lo sabe la API, que ya lo buscó; si todavía no, vale lo que
 * dijo la búsqueda. Con otra Ficha ya no está solo ahí.
 */
export const isSoloEnRespaldoSeguido = (
  seguimiento: Pick<Seguimiento, "fichas" | "isSoloEnRespaldo"> | undefined,
  isInSearch: boolean,
) =>
  seguimiento
    ? seguimiento.fichas.length === 1 && (seguimiento.isSoloEnRespaldo || isInSearch)
    : isInSearch;
