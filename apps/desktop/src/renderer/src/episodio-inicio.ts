import { type EstadoDeAnime, isSpecial, nextEpisodio, type Seguimiento } from "@rice-anime/shared";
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
  /** Su Sitio dice que terminó: no se espera ningún Episodio más. */
  isFinished: boolean;
}

/**
 * Qué pasaría al seguir un Anime con lo elegido. Con la lista incompleta no supone cuál es el
 * último: el Usuario tiene que pulsar una casilla.
 */
export function planStart(
  episodios: EpisodioVisto[],
  isComplete: boolean,
  choice: StartChoice,
  estado?: EstadoDeAnime | null,
): StartPlan {
  const numbers = episodios.map(({ number }) => number).filter((number) => !isSpecial(number));
  const last = numbers.at(-1) ?? null;
  const known = choice === "last" && last !== null ? last : nextEpisodio(last);
  const start = typeof choice === "number" ? choice : isComplete ? known : null;
  const published = start === null ? 0 : numbers.filter((number) => number >= start).length;
  return { start, last, published, isComplete, isFinished: estado === "finished" };
}

/** Si empieza después de todo lo publicado. */
export const isOnlyNew = ({ start, published }: StartPlan) => start !== null && published === 0;

/** El Episodio de inicio de un Seguimiento. */
export interface Inicio {
  number: number;
  /**
   * Está finalizado y se sigue desde después de su último Episodio: el de inicio no existe, y no se nombra. Se
   * guarda igual, por si su Sitio saca otro.
   */
  isSoloNuevos: boolean;
}

export const inicioOf = ({
  estado,
  startEpisodio,
  lastEpisodio,
}: Pick<Seguimiento, "estado" | "startEpisodio" | "lastEpisodio">): Inicio => ({
  number: startEpisodio,
  isSoloNuevos: estado === "finished" && startEpisodio > (lastEpisodio?.number ?? 0),
});

/** Desde dónde lo seguiría, para el botón que lo confirma: "Seguir desde el 5". */
export const desdeText = (plan: StartPlan) =>
  isOnlyNew(plan) && plan.isFinished ? "solo los nuevos" : `desde el ${plan.start}`;

/** Lo que sigue a cuántos se descargan. De uno finalizado no se espera ninguno más. */
const yLosQueSalgan = ({ isFinished }: StartPlan) =>
  isFinished ? "" : " y los que salgan después";

const onlyNewText = ({ start, isFinished }: StartPlan) =>
  isFinished
    ? "Solo nuevos: nada de lo publicado. Está finalizado y no se espera ninguno más"
    : `Solo nuevos: nada de lo publicado, empieza en el ${start}`;

/** `sitio` es el nombre del que tiene el Anime. */
export function startText(plan: StartPlan, sitio: string) {
  const { start, last, published, isComplete } = plan;
  if (start === null) {
    return last === null
      ? `Todavía no sabemos qué Episodios tiene en ${sitio}.`
      : `Pulsa una casilla. Todavía no sabemos cuál es el último Episodio en ${sitio}.`;
  }
  if (last === null) return `Todavía no hay Episodios: empieza en el ${start}, cuando salga`;
  if (isOnlyNew(plan)) return onlyNewText(plan);
  if (published === 1) return `Descarga el ${start}${yLosQueSalgan(plan)}`;
  const count = isComplete ? published : `al menos ${published}`;
  return `Descarga ${count} ya publicados${yLosQueSalgan(plan)}`;
}

/** Lo mismo al elegirlo otra vez, porque la Ficha elegida no llega al que tenía. La lista está completa. */
export function restartText(plan: StartPlan) {
  const { start, last, published } = plan;
  if (last === null) return `Todavía no hay Episodios: empieza en el ${start}, cuando salga.`;
  if (isOnlyNew(plan)) return `${onlyNewText(plan)}.`;
  const count = published === 1 ? "1 ya publicado" : `${published} ya publicados`;
  return `Descarga ${count}${yLosQueSalgan(plan)}. Lo que ya tienes no se repite.`;
}
