import type { FichasDeAnime, SitioId } from "@rice-anime/shared";
import { type AnimeConSitios, type Donde, isDisponible } from "../../shared/sin-sitio.ts";

/**
 * En qué Sitio se ofrece elegir la Ficha de un Anime que no la tiene ahí: uno donde haya varias parecidas, o el
 * primero que se pueda leer. `null` si ya la tiene en todos. `enSitios` es lo que hay en cada uno, si se sabe.
 */
export function sitioParaEmparejar(
  { fichas }: AnimeConSitios,
  enSitios: Pick<FichasDeAnime, "sitios"> | null,
  { activos, sitios }: Donde,
): SitioId | null {
  const faltan = activos.filter(({ id }) => !fichas.some(({ sitio }) => sitio === id));
  const legibles = faltan.filter((sitio) => isDisponible(sitio, sitios));
  const isUnclear = (id: SitioId) =>
    enSitios?.sitios.some(({ sitio, estado }) => sitio === id && estado === "unclear");
  const [first] = [...legibles.filter(({ id }) => isUnclear(id)), ...legibles, ...faltan];
  return first?.id ?? null;
}
