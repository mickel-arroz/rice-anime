import type { FichaRef } from "@rice-anime/shared";
import { useState } from "react";
import type { EpisodioVisto } from "../../shared/sitios.ts";
import type { Descargas } from "./descargas.ts";
import { casillaStateOf, type EnEstaPc } from "./en-esta-pc.ts";
import {
  canBeSuelto,
  dragFrom,
  dragTo,
  extendTo,
  moveTo,
  press,
  type SueltosMarcados,
  sinMarcar,
  sueltosIn,
} from "./sueltos.ts";

interface ElegirSueltosOptions {
  ficha: FichaRef;
  /** Los de todas sus Fichas. */
  episodios: EpisodioVisto[];
  /** Lo que hay en esta PC, por número; `null` mientras no se sabe qué le toca. */
  enPc: ReadonlyMap<number, EnEstaPc> | null;
  /** Se sabe que el Usuario no sigue el Anime, y puede elegir desde cuándo hacerlo. */
  canOffer: boolean;
  descargas: Pick<Descargas, "ask" | "askSueltos" | "dismissAskFailure">;
}

export type ElegirSueltos = ReturnType<typeof useElegirSueltos>;

/**
 * Pedir Episodios sueltos de un Anime: elegir varios, o pedir uno solo desde su casilla. Con ellos ya en la cola,
 * pregunta si también quiere seguirlo.
 */
export function useElegirSueltos(options: ElegirSueltosOptions) {
  const { ficha, episodios, enPc, canOffer, descargas } = options;
  /** `null` si no está eligiendo. */
  const [marcados, setMarcados] = useState<SueltosMarcados | null>(null);
  /** Los que se están pidiendo: al entrar en la cola dejan de poder elegirse. */
  const [asking, setAsking] = useState<number[] | null>(null);
  /** Los que acaba de pedir de un Anime que no sigue. */
  const [asked, setAsked] = useState<number[] | null>(null);
  const [wasOpen, setWasOpen] = useState(false);

  const elegibles = {
    numbers: episodios.map(({ number }) => number),
    canPick: (number: number) => enPc !== null && canBeSuelto(casillaStateOf(enPc, number)),
  };
  const change = (next: (marcados: SueltosMarcados) => SueltosMarcados) =>
    setMarcados((current) => current && next(current));
  const finish = (numbers: number[]) => {
    if (canOffer) setAsked(numbers);
  };
  const elegidos = asking ?? sueltosIn(marcados ?? sinMarcar, elegibles);

  return {
    isOpen: marcados !== null,
    /** Se acaba de salir de elegir: el foco vuelve a su botón. */
    isBack: marcados === null && wasOpen,
    open() {
      descargas.dismissAskFailure();
      setMarcados(sinMarcar);
      setWasOpen(true);
    },
    cancel() {
      descargas.dismissAskFailure();
      setMarcados(null);
    },

    /** De menor a mayor. */
    elegidos,
    canPick: elegibles.canPick,
    press: (number: number) => change((one) => press(one, number, elegibles)),
    moveTo: (number: number) => change((one) => moveTo(one, number)),
    dragFrom: (number: number) => change((one) => dragFrom(one, number)),
    dragTo: (number: number) => change((one) => dragTo(one, number, elegibles)),
    extendTo: (number: number, focused?: number) =>
      change((one) => extendTo(one, number, elegibles, focused)),

    /** Los pone en la cola. Si no se pudo, siguen elegidos. */
    async confirm() {
      setAsking(elegidos);
      const isAsked = await descargas.askSueltos(ficha, elegidos);
      setAsking(null);
      if (!isAsked) return;
      setMarcados(null);
      finish(elegidos);
    },
    /** Uno solo, desde su casilla. */
    async askOne(number: number) {
      if (await descargas.ask({ ...ficha, number }, "download")) finish([number]);
    },

    /** De cuáles se pregunta si también quiere seguir el Anime. Si ya lo sigue, no viene al caso. */
    pregunta: canOffer ? asked : null,
    closePregunta: () => setAsked(null),
  };
}
