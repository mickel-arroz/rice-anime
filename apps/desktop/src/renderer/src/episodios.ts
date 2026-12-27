import { episodioRangeSize, isSpecial } from "@rice-anime/shared";
import type { EpisodioVisto } from "../../shared/sitios.ts";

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
  if (episodios.length <= episodioRangeSize) return [{ label: "", episodios }];
  const groups = Map.groupBy(episodios, ({ number }) =>
    // El 0 va con los primeros, y el 100.5 con el 100.
    Math.max(0, Math.floor((Math.floor(number) - 1) / episodioRangeSize)),
  );
  return [...groups.values()].map((group) => {
    const [first, last] = [group.at(0), group.at(-1)].map((e) => Math.floor(e?.number ?? 0));
    return { label: `${first} a ${last}`, episodios: group };
  });
}

/** El número como se ve en su casilla: "01", "6.5", "1124". */
export const episodioLabel = (number: number) => String(number).padStart(2, "0");

/** El último no especial, o `null` si no hay ninguno. Van de menor a mayor. */
export const lastNumberOf = (episodios: Pick<EpisodioVisto, "number">[]) =>
  episodios.findLast(({ number }) => !isSpecial(number))?.number ?? null;

/** Cuándo se detectó el más reciente, o `null` si la API todavía no puso alguna fecha. */
export function lastDetection(episodios: EpisodioVisto[]) {
  const times = episodios.map(({ detectedAt }) => (detectedAt ? Date.parse(detectedAt) : null));
  if (times.length === 0 || times.includes(null)) return null;
  return new Date(Math.max(...times.map(Number)));
}
