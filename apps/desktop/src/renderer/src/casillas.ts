import { sinSitioName } from "../../shared/sin-sitio.ts";
import type { EnEstaPcState } from "./en-esta-pc.ts";

/** Qué es de un Episodio. */
export type CasillaState =
  | EnEstaPcState
  /** Nada que bajar: anterior al de inicio, o de un Anime sin seguir. */
  | "off"
  | "special"
  /** Aún no sale. */
  | "upcoming";

/** El estado exacto, como lo dicen los lectores de pantalla y el texto de un Episodio elegido. */
export const casillaNames: Record<CasillaState, string> = {
  downloaded: "Descargado",
  downloading: "Bajando",
  queued: "En cola",
  paused: "En pausa",
  apart: "Te espera",
  "no-sitio": sinSitioName,
  failed: "Descarga fallida",
  missing: "No está en la carpeta",
  changed: "El archivo cambió",
  cancelled: "Descarga cancelada",
  off: "Sin descargar",
  special: "especial",
  upcoming: "Aún no sale",
};

/** Las familias y cómo se llaman, en el orden de la leyenda. */
export const familiaNames = {
  downloaded: "Descargado",
  onTheWay: "En camino",
  paused: "En pausa",
  attention: "Necesita atención",
  off: "No se descarga",
};
export type Familia = keyof typeof familiaNames;

const familias: Record<CasillaState, Familia> = {
  downloaded: "downloaded",
  downloading: "onTheWay",
  queued: "onTheWay",
  paused: "paused",
  // No pide nada al Usuario: sigue solo.
  "no-sitio": "paused",
  upcoming: "onTheWay",
  apart: "attention",
  failed: "attention",
  changed: "attention",
  off: "off",
  cancelled: "off",
  // Borrar lo ya visto es lo normal: no es un problema (ADR 0004).
  missing: "off",
  special: "off",
};

/** Lo que se ve de un estado: de su familia salen el color y el icono de la casilla. */
export const familiaOf = (state: CasillaState) => familias[state];

/** Las que hay entre esos estados, sin repetir y en el orden de la leyenda. */
export function familiasIn(states: Iterable<CasillaState>): Familia[] {
  const found = new Set([...states].map(familiaOf));
  return (Object.keys(familiaNames) as Familia[]).filter((familia) => found.has(familia));
}
