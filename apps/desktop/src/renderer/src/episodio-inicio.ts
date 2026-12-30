import {
  type EstadoDeAnime,
  type FichaRef,
  isSpecial,
  nextEpisodio,
  type Seguimiento,
  sitioOf,
} from "@rice-anime/shared";
import {
  type DescargasDeEstaPc,
  type DescargasState,
  isSameAnimeIn,
  pendientesEnEstaPc,
} from "../../shared/descargas.ts";
import type { EpisodioVisto } from "../../shared/sitios.ts";
import type { CasillaState } from "./casillas.ts";
import { type EnEstaPc, enEstaPc, isEnCola } from "./en-esta-pc.ts";
import { lastNumberOf } from "./episodios.ts";
import { numbersSentence, numbersText } from "./numeros.ts";

/** "Desde un Episodio" o "Solo los nuevos". */
export type StartOption = "from" | "new";

/** Lo que lleva elegido el Usuario. */
export interface StartChoice {
  option: StartOption;
  /** El de "Desde un Episodio", aunque ahora esté en la otra. `null` si no eligió ninguno: se propone el último. */
  from: number | null;
}

/** El Anime del que se elige el Episodio de inicio. */
export interface AnimeElegible {
  /** La Ficha a la vista. */
  ficha: FichaRef;
  /** Entre los que se elige, de menor a mayor. */
  episodios: EpisodioVisto[];
  /** Los que además tiene por sus otras Fichas, si no están en `episodios`: también bajan. */
  deOtras?: EpisodioVisto[];
  /** Los que ningún Sitio puede dar ahora: ni bajan ni se piden. */
  noDisponibles?: number[];
  /** Si la lista llega hasta el último del Sitio. */
  isComplete: boolean;
  estado?: EstadoDeAnime | null | undefined;
}

/** Lo que decide qué baja sola esta PC. */
export interface EstaPc {
  /** Desde cuándo descarga sola, o `null` si no lo hace. */
  downloadsSince: string | null;
  /** Desde cuándo se sigue el Anime, o `null` si todavía no. */
  followedAt: string | null;
  descargas: DescargasDeEstaPc & Pick<DescargasState, "pedidos">;
}

/** Qué pasaría al confirmar una de las opciones. */
export interface StartPlan {
  option: StartOption;
  /** El Episodio de inicio, o `null` si todavía no se puede saber. */
  start: number | null;
  /** El último no especial de la lista. */
  last: number | null;
  /** Los ya publicados que esta PC bajaría sola, y que todavía no tiene en la Cola. */
  bajan: number[];
  /** Los que no: se quedan en "Los que faltan". */
  quedan: number[];
  /** Desde el inicio hay alguno que ya bajó o que está en camino. */
  hasOthers: boolean;
  /** Se sabe qué está en la Cola. Si no, puede que `bajan` cuente de más. */
  isColaKnown: boolean;
  /** Esta PC descarga sola. */
  isDownloading: boolean;
  isComplete: boolean;
  /** Su Sitio dice que terminó: no se espera ningún Episodio más. */
  isFinished: boolean;
  /** El nombre del Sitio a la vista. */
  sitio: string;
  /** Cómo quedaría la casilla de un Episodio. */
  stateOf: (number: number) => CasillaState;
}

/** Las opciones que hay, y la elegida, que es una de ellas. */
export interface StartPlans {
  chosen: StartPlan;
  from: StartPlan;
  /** `null` si está finalizado: no se esperan nuevos, y solo se elige desde qué Episodio. */
  new: StartPlan | null;
}

/**
 * Qué pasaría al seguir un Anime, o al cambiar su inicio, con cada opción. Con la lista incompleta no supone
 * cuál es el último: el Usuario tiene que pulsar una casilla. Si termina mientras tenía "Solo los nuevos", vale
 * el Episodio que hubiera elegido antes o, sin ninguno, el último.
 */
export function planStart(anime: AnimeElegible, pc: EstaPc, choice: StartChoice): StartPlans {
  const last = lastNumberOf(anime.episodios);
  const next = nextEpisodio(last);
  const known = (number: number) => (anime.isComplete ? number : null);
  const planOf = planner(anime, pc, last);
  const from = planOf("from", choice.from ?? known(last ?? next));
  const nuevos = anime.estado === "finished" ? null : planOf("new", known(next));
  return { chosen: (choice.option === "new" && nuevos) || from, from, new: nuevos };
}

function planner(anime: AnimeElegible, pc: EstaPc, last: number | null) {
  const { ficha, episodios, deOtras = [], noDisponibles = [], isComplete, estado } = anime;
  const { downloadsSince, followedAt, descargas } = pc;
  const seen = new Set(episodios.map(({ number }) => number));
  const all = [...episodios, ...deOtras.filter(({ number }) => !seen.has(number))].sort(
    (a, b) => a.number - b.number,
  );
  const enPc = enEstaPc(ficha, descargas);
  const requested = requestedIn(ficha, descargas);
  const since = downloadsSince === null ? null : Date.parse(downloadsSince);
  /** Lo mismo que mira la API para ponerlo en la Cola. Sin fecha, se está detectando ahora. */
  const isAtrasado = ({ detectedAt }: EpisodioVisto) =>
    since !== null && [followedAt, detectedAt].some((at) => at === null || Date.parse(at) > since);

  return (option: StartOption, start: number | null): StartPlan => {
    const desdeInicio =
      start === null
        ? []
        : all.filter(
            ({ number }) =>
              number >= start && !isSpecial(number) && !noDisponibles.includes(number),
          );
    const bajan = desdeInicio
      .filter((episodio) => isAtrasado(episodio) && canReturn(enPc.get(episodio.number)))
      .map(({ number }) => number);
    const willDownload = new Set(bajan);
    const { faltan } = pendientesEnEstaPc(
      ficha,
      desdeInicio.map(({ number }) => number),
      start ?? undefined,
      descargas,
    );
    const quedan = faltan.filter((number) => !willDownload.has(number));
    return {
      ...{ option, start, last, bajan, quedan, isComplete },
      hasOthers: desdeInicio.length > bajan.length + quedan.length,
      isColaKnown: descargas.cola !== null,
      isDownloading: since !== null,
      isFinished: estado === "finished",
      sitio: sitioOf(ficha.sitio).name,
      stateOf(number) {
        const state = enPc.get(number)?.state;
        if (willDownload.has(number)) return "queued";
        // Los atrasados anteriores salen de la Cola, también el que está en curso o te espera; lo pedido a mano, no.
        const isInCola = state !== undefined && isEnCola(state);
        const isOut = isInCola && start !== null && number < start && !requested.has(number);
        if (state && !isOut) return state;
        return isSpecial(number) ? "special" : "off";
      },
    };
  };
}

/** Si uno que ya se intentó, o que nunca se tuvo, puede entrar en la Cola sin pedirlo. */
const canReturn = (one: EnEstaPc | undefined) =>
  one === undefined ||
  // Volvería a fallar mientras el Usuario no mueva ese archivo.
  (one.state === "failed" && one.last.fallo.reason !== "foreign-file");

/** Los de un Anime que se pidieron a mano. */
const requestedIn = (ficha: FichaRef, descargas: EstaPc["descargas"]) =>
  new Set(descargas.pedidos.filter(isSameAnimeIn(descargas, ficha)).map(({ number }) => number));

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

/** Cómo empieza quien ya lo sigue desde ahí. `last` es el último Episodio no especial, si hay alguno. */
export const choiceOf = (startEpisodio: number, last: number | null): StartChoice =>
  startEpisodio > (last ?? 0) && last !== null
    ? { option: "new", from: null }
    : { option: "from", from: startEpisodio };

/** Desde cuándo lo sigue, en su Detalle. `last` es el último Episodio no especial, si hay alguno. */
export function inicioText({ number, isSoloNuevos }: Inicio, last: number | null) {
  if (isSoloNuevos) return "Sigues solo los nuevos";
  const isNext = last !== null && number > last;
  return `Sigues ${isNext ? "solo los nuevos, " : ""}desde el ${number}`;
}

/** Lo elegido, detrás de "Seguir" o "Guardar". `null` si todavía falta elegir. */
export function confirmText(plans: StartPlans) {
  const { option, start } = plans.chosen;
  if (start === null) return null;
  return option === "new" ? "solo los nuevos" : `desde el ${start}`;
}

/** Qué bajará con una opción. */
export function optionText(plan: StartPlan) {
  const { option, start, last, bajan, isDownloading, sitio } = plan;
  if (start === null) {
    if (last === null) return `Todavía no sabemos qué Episodios tiene en ${sitio}.`;
    const unknown = `Todavía no sabemos cuál es el último Episodio en ${sitio}.`;
    return option === "from" ? `Pulsa una casilla. ${unknown}` : unknown;
  }
  if (last === null) return `Todavía no hay Episodios: empieza en el ${start}, cuando salga.`;
  const isOnlyNew = option === "new" && bajan.length === 0;
  if (!isDownloading) {
    const desde = `desde el ${start}${isOnlyNew ? ", cuando salga" : ""}`;
    return `Aquí no baja nada: esta PC no descarga sola. En las que sí, ${desde}.`;
  }
  if (isOnlyNew) return `Nada de lo publicado. Empieza en el ${start}, cuando salga.`;
  if (!plan.isColaKnown) {
    return "No sabemos cuántos bajarán: falta comprobar qué le toca a esta PC.";
  }
  return publishedText(plan);
}

function publishedText({ bajan, quedan, hasOthers, isComplete, isFinished }: StartPlan) {
  const later = isFinished ? "" : ", y los que salgan después";
  const atLeast = isComplete ? "" : "al menos ";
  const count = () => {
    if (bajan.length === 0) {
      return isFinished
        ? "No baja ninguno."
        : "Por ahora no baja ninguno, solo los que salgan después.";
    }
    if (bajan.length === 1) return `Baja ${atLeast}${numbersText(bajan)}${later}.`;
    return `Bajan ${atLeast}${bajan.length}, ${numbersText(bajan)}${later}.`;
  };
  const left = () => {
    const which = numbersSentence(quedan);
    return quedan.length === 1
      ? `${which} no baja solo: queda en los que faltan.`
      : `${which} no bajan solos: quedan en los que faltan.`;
  };
  return [
    count(),
    quedan.length > 0 && left(),
    // Lo que esté en la carpeta sin registrar se encuentra al seguirlo, o al ir a bajarlo: antes no se sabe.
    (hasOthers || bajan.length > 0) &&
      "No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  ]
    .filter(Boolean)
    .join(" ");
}
