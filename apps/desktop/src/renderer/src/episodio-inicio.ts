import { isSpecial, nextEpisodio } from "@rice-anime/shared";
import type { EpisodioVisto } from "../../shared/sitios.ts";

/** Lo que eligió el Usuario: el último publicado (lo sugerido), solo nuevos, o una casilla. */
export type StartChoice = "last" | "new" | number;

export interface StartPlan {
  /** El Episodio de inicio, o `null` si todavía no se puede saber. */
  start: number | null;
  /** El último no especial de la lista. */
  last: number | null;
  /** Cuántos de la lista se descargarán. Los especiales no se descargan solos. */
  published: number;
  /** Si la lista llega hasta el último del Sitio. */
  isComplete: boolean;
}

/**
 * Qué pasaría al seguir un Anime con lo elegido. Con la lista incompleta no supone cuál es el
 * último: el Usuario tiene que pulsar una casilla.
 */
export function planStart(
  episodios: EpisodioVisto[],
  isComplete: boolean,
  choice: StartChoice,
): StartPlan {
  const numbers = episodios.map(({ number }) => number).filter((number) => !isSpecial(number));
  const last = numbers.at(-1) ?? null;
  const known = choice === "last" && last !== null ? last : nextEpisodio(last);
  const start = typeof choice === "number" ? choice : isComplete ? known : null;
  const published = start === null ? 0 : numbers.filter((number) => number >= start).length;
  return { start, last, published, isComplete };
}

/** Si empieza después de todo lo publicado. */
export const isOnlyNew = ({ start, published }: StartPlan) => start !== null && published === 0;

/** `sitio` es el nombre del que tiene el Anime. */
export function startText(plan: StartPlan, sitio: string) {
  const { start, last, published, isComplete } = plan;
  if (start === null) {
    return last === null
      ? `Todavía no sabemos qué Episodios tiene en ${sitio}.`
      : `Pulsa una casilla. Todavía no sabemos cuál es el último Episodio en ${sitio}.`;
  }
  if (last === null) return `Todavía no hay Episodios: empieza en el ${start}, cuando salga`;
  if (isOnlyNew(plan)) return `Solo nuevos: nada de lo publicado, empieza en el ${start}`;
  if (published === 1) return `Descarga el ${start} y los que salgan después`;
  const count = isComplete ? published : `al menos ${published}`;
  return `Descarga ${count} ya publicados y los que salgan después`;
}

/** Lo mismo al elegirlo otra vez, porque la Ficha elegida no llega al que tenía. La lista está completa. */
export function restartText(plan: StartPlan) {
  const { start, last, published } = plan;
  if (last === null) return `Todavía no hay Episodios: empieza en el ${start}, cuando salga.`;
  if (isOnlyNew(plan)) return `Solo nuevos: nada de lo publicado, empieza en el ${start}.`;
  const count = published === 1 ? "1 ya publicado" : `${published} ya publicados`;
  return `Descarga ${count} y los que salgan después. Lo que ya tienes no se repite.`;
}
