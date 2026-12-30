import type { FichaRef, Sitio, SitioId } from "@rice-anime/shared";
import { type Caida, isComoCaido, noDisponible, type SitiosState } from "./sitios.ts";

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
export type SinSitio = { why: "caido"; caidos: SitioCaido[] } | { why: "apagado" };
interface SitioCaido {
  sitio: Sitio;
  cause: Caida["cause"];
}

/** Se puede leer ahora, sin que el Usuario haga nada. */
export const isDisponible = ({ id }: Sitio, sitios: SitiosState) => {
  const { porComprobar, ...state } = sitios[id];
  return !porComprobar && noDisponible(state) === null;
};

/**
 * Por qué está caído, o lo estaba y todavía no se comprobó que haya vuelto. `null` si no lo está: a uno que pide la
 * verificación solo le falta que el Usuario la pase.
 */
export function whyCaido(sitio: Sitio, sitios: SitiosState): Caida["cause"] | null {
  const { porComprobar = null, ...state } = sitios[sitio.id];
  const why = noDisponible(state);
  if (why === "verification") return isComoCaido(sitio, why) ? "unresponsive" : null;
  return why ?? porComprobar;
}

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
  const caidos = suyos.flatMap((sitio): SitioCaido[] => {
    const cause = whyCaido(sitio, sitios);
    return cause ? [{ sitio, cause }] : [];
  });
  if (caidos.length < suyos.length) return null;
  if (!activos.every((sitio) => isSuyo(sitio) || buscadoEn.includes(sitio.id))) return null;
  return caidos.length > 0 ? { why: "caido", caidos } : { why: "apagado" };
}

const list = new Intl.ListFormat("es");

/** Por qué no se puede descargar más de él por ahora. Un Sitio apagado no se nombra. */
export function sinSitioText(sinSitio: SinSitio) {
  if (sinSitio.why === "apagado")
    return "Ninguno de los sitios que usa la app lo tiene ahora. Lo sigue buscando sola.";
  const caidosPor = (cause: Caida["cause"]) =>
    sinSitio.caidos.filter((one) => one.cause === cause).map(({ sitio }) => sitio.name);
  const mudos = caidosPor("unresponsive");
  const cambiados = caidosPor("changed");
  const noResponden = `${list.format(mudos)} no ${mudos.length === 1 ? "responde" : "responden"}`;
  if (cambiados.length === 0)
    return `${noResponden}, y ningún otro sitio lo tiene. La app vuelve a probar sola.`;
  return [
    mudos.length > 0 && `${noResponden}. La app vuelve a probar sola.`,
    `${list.format(cambiados)} ${cambiados.length === 1 ? "cambió" : "cambiaron"} su página y esta versión de rice-anime no la entiende: hace falta actualizar la app.`,
    "Ningún otro sitio lo tiene.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** La etiqueta, y lo que se dice de sus Descargas. */
export const sinSitioName = "Sin sitio disponible";
