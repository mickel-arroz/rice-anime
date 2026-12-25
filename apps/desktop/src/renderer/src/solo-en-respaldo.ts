import { searchPageSize, sitioRespaldo } from "@rice-anime/shared";
import type { AnimeEncontrado, SitioReading } from "../../shared/sitios.ts";

/** Sin tildes, signos ni mayúsculas, que cada Sitio pone a su manera. */
const plain = (title: string) =>
  title
    .normalize("NFD")
    .replace(/[^\p{Letter}\p{Number}]/gu, "")
    .toLowerCase();

/**
 * Si ese resultado solo está en jkanime, según la misma búsqueda en AnimeAV1. Sin saberlo seguro, no:
 * si no se leyó, o si trae la página llena y puede haber más.
 */
export function isSoloEnRespaldo(
  { sitio, slug, title }: AnimeEncontrado,
  enPrincipal: SitioReading<AnimeEncontrado[]> | null,
) {
  if (sitio !== sitioRespaldo.id || enPrincipal?.status !== "read") return false;
  if (enPrincipal.value.length >= searchPageSize) return false;
  return !enPrincipal.value.some(
    (other) => other.slug === slug || plain(other.title) === plain(title),
  );
}
