import { type AnimeNuevo, isSameFicha } from "@rice-anime/shared";
import { isSameAnime, withAnime, withoutAnime } from "../../shared/animes-nuevos.ts";

/** Un "No me interesa", o su "Deshacer": mientras se guarda, si falló, o mientras se ofrece deshacerlo. */
interface Descarte {
  /** Como se veía al pulsar. */
  anime: AnimeNuevo;
  /** Lo que se ve: lo último que pulsó el Usuario, salvo que fallara. */
  isDiscarded: boolean;
  /** Lo último que se sabe que tiene la API. */
  isSavedAsDiscarded: boolean;
  /** Los cambios que todavía se están guardando. */
  savingCount: number;
  /** Sigue en su lugar, difuminado y con "Deshacer". */
  isOffered: boolean;
  /** El último cambio no se pudo guardar, y volvió a como estaba. */
  isFailed: boolean;
}

export interface Descartes {
  list: Descarte[];
  /** Los que se difuminaron hasta ahora. Con cada uno, el plazo de todos vuelve a empezar. */
  offerCount: number;
}

export const noDescartes: Descartes = { list: [], offerCount: 0 };

export type DescarteAction =
  /** "No me interesa" o "Deshacer". */
  | { type: "press"; anime: AnimeNuevo; isDiscarded: boolean }
  /** La API respondió a uno de esos. Responde en el orden en que se pulsaron. */
  | { type: "settle"; anime: AnimeNuevo; isDiscarded: boolean; isSaved: boolean }
  /** Terminó la oferta de deshacer, la de todos a la vez. */
  | { type: "endOffer" }
  /** El Usuario ya vio que falló. */
  | { type: "dismiss"; anime: AnimeNuevo };

export function reduceDescartes(state: Descartes, action: DescarteAction): Descartes {
  const list = changed(state.list, action).filter(
    ({ savingCount, isOffered, isFailed }) => savingCount > 0 || isOffered || isFailed,
  );
  const wasOffered = ({ anime }: Descarte) =>
    state.list.some((one) => one.isOffered && isSameFicha(one.anime, anime));
  const isNewOffer = list.some((one) => one.isOffered && !wasOffered(one));
  return { list, offerCount: state.offerCount + Number(isNewOffer) };
}

function changed(list: Descarte[], action: DescarteAction): Descarte[] {
  if (action.type === "endOffer") return list.map((one) => ({ ...one, isOffered: false }));

  const isWanted = ({ anime }: Descarte) => isSameFicha(anime, action.anime);
  if (action.type !== "press") {
    const change = (one: Descarte) =>
      action.type === "dismiss" ? { ...one, isFailed: false } : settled(one, action);
    return list.map((one) => (isWanted(one) ? change(one) : one));
  }
  const { anime, isDiscarded } = action;
  const before = list.find(isWanted);
  return [
    ...list.filter((one) => one !== before),
    {
      ...{ anime, isDiscarded, isOffered: isDiscarded, isFailed: false },
      isSavedAsDiscarded: before?.isSavedAsDiscarded ?? !isDiscarded,
      savingCount: (before?.savingCount ?? 0) + 1,
    },
  ];
}

function settled(
  one: Descarte,
  { isDiscarded, isSaved }: Extract<DescarteAction, { type: "settle" }>,
): Descarte {
  const savingCount = one.savingCount - 1;
  const isSavedAsDiscarded = isSaved ? isDiscarded : one.isSavedAsDiscarded;
  const next = { ...one, savingCount, isSavedAsDiscarded };
  // Falta otro, o quedó como el Usuario quería.
  if (savingCount > 0 || one.isDiscarded === isSavedAsDiscarded) return next;
  return {
    ...next,
    ...{ isDiscarded: isSavedAsDiscarded, isOffered: isSavedAsDiscarded, isFailed: true },
  };
}

export interface NuevoALaVista {
  anime: AnimeNuevo;
  /** Se acaba de quitar, y todavía se puede deshacer. */
  isFaded: boolean;
}

/** Lo que se ve de la última lista que se cargó, que puede no saber todavía lo que pulsó el Usuario. */
export function shownNuevos(animes: AnimeNuevo[], { list }: Descartes): NuevoALaVista[] {
  const current = list.filter(({ savingCount, isOffered }) => savingCount > 0 || isOffered);
  let shown = animes;
  for (const { anime, isDiscarded, isOffered } of current) {
    shown = (isDiscarded && !isOffered ? withoutAnime : withAnime)(shown, anime);
  }
  return shown.map((anime) => {
    const descarte = current.find((one) => isSameAnime(one.anime, anime));
    return { anime: descarte?.anime ?? anime, isFaded: descarte?.isOffered ?? false };
  });
}

export interface DescarteFallido {
  anime: AnimeNuevo;
  kind: "discard" | "restore";
}

/** Los que no se pudieron guardar. Si según la última lista al final sí se guardó, no cuenta. */
export const failedDescartes = (animes: AnimeNuevo[], { list }: Descartes): DescarteFallido[] =>
  list
    .filter(({ anime, isDiscarded, isFailed }) => {
      const isListed = animes.some((one) => isSameAnime(one, anime));
      return isFailed && isListed !== isDiscarded;
    })
    .map(({ anime, isDiscarded }) => ({ anime, kind: isDiscarded ? "restore" : "discard" }));
