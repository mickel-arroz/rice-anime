import { isSpecial } from "@rice-anime/shared";
import type { EpisodioVisto } from "../../shared/jkanime.ts";

/** Cuántos Episodios muestra la cuadrícula a la vez. */
const rangeSize = 100;

export interface EpisodioRange {
  /** "1101 a 1124". */
  label: string;
  episodios: EpisodioVisto[];
}

/**
 * Reparte los Episodios, que van de menor a mayor, en tramos por número: 1 a 100, 101 a 200… Si
 * caben en uno, no se reparten.
 */
export function episodioRanges(episodios: EpisodioVisto[]): EpisodioRange[] {
  if (episodios.length <= rangeSize) return [{ label: "", episodios }];
  const groups = Map.groupBy(episodios, ({ number }) =>
    // El 0 va con los primeros, y el 100.5 con el 100.
    Math.max(0, Math.floor((Math.floor(number) - 1) / rangeSize)),
  );
  return [...groups.values()].map((group) => {
    const [first, last] = [group.at(0), group.at(-1)].map((e) => Math.floor(e?.number ?? 0));
    return { label: `${first} a ${last}`, episodios: group };
  });
}

export interface EpisodioCell {
  /** Apagada: anterior al Episodio de inicio, o de un Anime que no lo tiene. */
  state: "off" | "start" | "included";
  special: boolean;
}

/** Cómo es la casilla de un Episodio, según el Episodio de inicio. */
export function episodioCell(number: number, start: number | null | undefined): EpisodioCell {
  const special = isSpecial(number);
  if (typeof start !== "number" || number < start) return { state: "off", special };
  return { state: number === start ? "start" : "included", special };
}

/** El número como se ve en su casilla: "01", "6.5", "1124". */
export const episodioLabel = (number: number) => String(number).padStart(2, "0");

/** Cuándo se detectó el más reciente, o `null` si la API todavía no puso alguna fecha. */
export function lastDetection(episodios: EpisodioVisto[]) {
  const times = episodios.map(({ detectedAt }) => (detectedAt ? Date.parse(detectedAt) : null));
  if (times.length === 0 || times.includes(null)) return null;
  return new Date(Math.max(...times.map(Number)));
}
