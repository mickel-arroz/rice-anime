import type { FichaRef, Sitio, SitioId } from "@rice-anime/shared";
import { isComoCaido, noDisponible, type SitiosState } from "./sitios.ts";

/** Lo que se sabe de un Anime que se sigue o es Visto. */
export interface AnimeConSitios {
  /** Las de los Sitios que se usan. Si están apagados todos los suyos, las de esos. */
  fichas: FichaRef[];
  /** Los Sitios en los que ya se buscó, y no estaba o no quedó claro. */
  buscadoEn?: SitioId[] | undefined;
}

/** Los Sitios que se usan, por prioridad, y cómo está cada uno. */
export interface Donde {
  activos: readonly Sitio[];
  sitios: SitiosState;
}

/**
 * Por qué un Anime no tiene ningún Sitio disponible: están caídos todos los que lo tienen, que son esos, o se
 * apagaron. Con uno apagado y otro caído, manda el caído: es el que puede volver solo.
 */
export type SinSitio = { why: "caido"; caidos: Sitio[] } | { why: "apagado" };

/** Se puede leer ahora, sin que el Usuario haga nada. */
export const isDisponible = ({ id }: Sitio, sitios: SitiosState) => {
  const { porComprobar = false, ...state } = sitios[id];
  return !porComprobar && noDisponible(state) === null;
};

/** Está caído, o lo estaba y todavía no se comprobó que haya vuelto. */
const isCaido = (sitio: Sitio, sitios: SitiosState) => {
  const state = sitios[sitio.id];
  return state.porComprobar === true || isComoCaido(sitio, noDisponible(state));
};

/**
 * Lo que tiene un Anime sin Sitio disponible, o `null` si tiene alguno, si a alguno solo le falta la verificación, o si
 * todavía no se buscó en todos los demás.
 */
export function sinSitioOf(
  { fichas, buscadoEn = [] }: AnimeConSitios,
  { activos, sitios }: Donde,
): SinSitio | null {
  const isSuyo = ({ id }: Sitio) => fichas.some(({ sitio }) => sitio === id);
  const suyos = activos.filter(isSuyo);
  if (!suyos.every((sitio) => isCaido(sitio, sitios))) return null;
  if (!activos.every((sitio) => isSuyo(sitio) || buscadoEn.includes(sitio.id))) return null;
  return suyos.length > 0 ? { why: "caido", caidos: suyos } : { why: "apagado" };
}

const list = new Intl.ListFormat("es");

/** Por qué no se puede descargar más de él por ahora. Un Sitio apagado no se nombra. */
export function sinSitioText(sinSitio: SinSitio) {
  if (sinSitio.why === "apagado")
    return "Ninguno de los sitios que usa la app lo tiene ahora. Lo sigue buscando sola.";
  const { caidos } = sinSitio;
  const names = list.format(caidos.map(({ name }) => name));
  return `${names} no ${caidos.length === 1 ? "responde" : "responden"}, y ningún otro sitio lo tiene. La app vuelve a probar sola.`;
}

/** La etiqueta, y lo que se dice de sus Descargas. */
export const sinSitioName = "Sin sitio disponible";
