import type { Sitio, UltimoAgregado } from "@rice-anime/shared";
import { noDisponible, type SitiosState } from "../../shared/sitios.ts";
import { ultimosDeRespaldo } from "./messages.ts";

/**
 * De qué Sitio son los Últimos agregados, si es porque los que van antes no están disponibles. `null` si no hace
 * falta decirlo.
 */
export function deRespaldoText(
  [ultimo]: readonly Pick<UltimoAgregado, "sitio">[],
  sitios: SitiosState,
  activos: readonly Sitio[],
) {
  const index = activos.findIndex(({ id }) => id === ultimo?.sitio);
  const sitio = activos[index];
  const anteriores = activos.slice(0, Math.max(index, 0));
  const isAvailable = ({ id }: Sitio) => noDisponible(sitios[id]) === null;
  if (!sitio || anteriores.length === 0) return null;
  if (!isAvailable(sitio) || anteriores.some(isAvailable)) return null;
  return ultimosDeRespaldo(sitio, anteriores);
}
