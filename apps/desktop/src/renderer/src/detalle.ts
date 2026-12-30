import type { Seguimiento } from "@rice-anime/shared";
import { useCallback, useReducer } from "react";
import type { Descargas } from "./descargas.ts";
import { casillaStateOf, type EnEstaPc } from "./en-esta-pc.ts";
import {
  type AnimeElegible,
  choiceOf,
  type EstaPc,
  planStart,
  type StartChoice,
  type StartPlans,
} from "./episodio-inicio.ts";
import { lastNumberOf } from "./episodios.ts";
import {
  alAbrir,
  type EleccionKind,
  isVigente,
  type Modo,
  reduceDetalle,
} from "./modo-del-detalle.ts";
import {
  canBeSuelto,
  dragFrom,
  dragTo,
  extendTo,
  moveTo,
  press,
  type SueltosMarcados,
  sueltosIn,
} from "./sueltos.ts";

interface DetalleOptions {
  anime: AnimeElegible;
  /** Su lista se leyó completa alguna vez. Si no, no se sabe entre cuáles se elige el inicio. */
  canChoose: boolean;
  seguimiento: Seguimiento | undefined;
  /** Si el Usuario sigue el Anime, o `null` si todavía no se sabe. */
  isFollowed: boolean | null;
  /** Lo que hay en esta PC, por número; `null` mientras no se sabe qué le toca. */
  enPc: ReadonlyMap<number, EnEstaPc> | null;
  downloadsSince: EstaPc["downloadsSince"];
  descargas: Pick<Descargas, "ask" | "askSueltos" | "dismissAskFailure"> & EstaPc["descargas"];
}

/** Desde cuándo se sigue el Anime, mientras se elige. */
export interface Eleccion {
  kind: EleccionKind;
  plans: StartPlans;
  /** El que tiene, si lo está cambiando. */
  current: Seguimiento | undefined;
}

/** Los Episodios sueltos, mientras se eligen. */
export interface Sueltos {
  /** De menor a mayor. */
  elegidos: number[];
  canPick: (number: number) => boolean;
  press: (number: number) => void;
  moveTo: (number: number) => void;
  dragFrom: (number: number) => void;
  dragTo: (number: number) => void;
  extendTo: (number: number, focused?: number) => void;
  /** Los pone en la cola. Si no se pudo, siguen elegidos. */
  confirm: () => Promise<void>;
  cancel: () => void;
}

/** El modo del Detalle, con lo que hace falta para pintarlo. */
export type ModoALaVista =
  | Extract<Modo, { name: "ver" | "pregunta" }>
  | { name: "inicio"; eleccion: Eleccion }
  | { name: "sueltos"; sueltos: Sueltos };

export type DetalleDeAnime = ReturnType<typeof useDetalle>;

/**
 * Lo que hace el Usuario en el Detalle de un Anime: verlo, elegir desde cuándo se sigue, pedir Episodios sueltos o
 * responder si también quiere seguirlo.
 */
export function useDetalle(options: DetalleOptions) {
  const { anime, canChoose, seguimiento, isFollowed, enPc, downloadsSince, descargas } = options;
  const { ficha, episodios, noDisponibles = [] } = anime;
  const [{ modo, casilla, vuelveDe }, dispatch] = useReducer(reduceDetalle, alAbrir);
  /** Siempre la misma: así, las casillas que no cambian no se vuelven a pintar. */
  const pressCasilla = useCallback(
    (number: number, isOpen: boolean) => dispatch({ type: "press", number, isOpen }),
    [],
  );
  // Se cierra, y no solo se oculta: si no, volvería cuando otro Dispositivo deshiciera su cambio.
  if (!isVigente(modo, isFollowed)) dispatch({ type: "expire" });
  const canFollow = isFollowed === false && canChoose;
  /** Al pasar a la Ficha principal se queda un momento sin datos: lo que hacía espera a que vuelvan. */
  const isWaiting = !canChoose || isFollowed === null;

  const eleccionOf = ({ kind, choice }: Extract<Modo, { name: "inicio" }>): Eleccion => ({
    kind,
    plans: planStart(
      anime,
      { downloadsSince, descargas, followedAt: seguimiento?.createdAt ?? null },
      choice,
    ),
    current: seguimiento,
  });

  function sueltosOf({ marcados, asking }: Extract<Modo, { name: "sueltos" }>): Sueltos {
    const elegibles = {
      numbers: episodios.map(({ number }) => number),
      canPick: (number: number) =>
        enPc !== null &&
        !noDisponibles.includes(number) &&
        canBeSuelto(casillaStateOf(enPc, number)),
    };
    const elegidos = asking ?? sueltosIn(marcados, elegibles);
    const mark = (mark: (marcados: SueltosMarcados) => SueltosMarcados) =>
      dispatch({ type: "mark", mark });
    return {
      elegidos,
      canPick: elegibles.canPick,
      press: (number) => mark((one) => press(one, number, elegibles)),
      moveTo: (number) => mark((one) => moveTo(one, number)),
      dragFrom: (number) => mark((one) => dragFrom(one, number)),
      dragTo: (number) => mark((one) => dragTo(one, number, elegibles)),
      extendTo: (number, focused) => mark((one) => extendTo(one, number, elegibles, focused)),
      async confirm() {
        dispatch({ type: "asking", numbers: elegidos });
        const isAsked = await descargas.askSueltos(ficha, elegidos);
        dispatch(
          isAsked
            ? { type: "asked", numbers: elegidos, canFollow }
            : { type: "asking", numbers: null },
        );
      },
      cancel() {
        descargas.dismissAskFailure();
        dispatch({ type: "leave", name: "sueltos" });
      },
    };
  }

  function modoALaVista(): ModoALaVista {
    switch (modo.name) {
      case "ver":
        return modo;
      case "sueltos":
        return { name: "sueltos", sueltos: sueltosOf(modo) };
      case "inicio":
        return isWaiting ? { name: "ver" } : { name: "inicio", eleccion: eleccionOf(modo) };
      case "pregunta":
        return isWaiting ? { name: "ver" } : modo;
    }
  }

  return {
    modo: modoALaVista(),
    vuelveDe,

    /** Empieza a elegir desde cuándo seguirlo. */
    follow: () => dispatch({ type: "follow" }),
    /** Empieza a elegir otro inicio. */
    change() {
      if (!seguimiento) return;
      const choice = choiceOf(seguimiento.startEpisodio, lastNumberOf(episodios));
      dispatch({ type: "change", choice });
    },
    choose: (choice: Partial<StartChoice>) => dispatch({ type: "choose", choice }),
    closeInicio: () => dispatch({ type: "leave", name: "inicio" }),

    openSueltos() {
      descargas.dismissAskFailure();
      dispatch({ type: "sueltos" });
    },
    /** Pide uno solo, desde su casilla. */
    async askOne(number: number) {
      dispatch({ type: "keep", number });
      if (await descargas.ask({ ...ficha, number }, "download"))
        dispatch({ type: "asked", numbers: [number], canFollow });
    },
    closePregunta: () => dispatch({ type: "leave", name: "pregunta" }),

    casilla: {
      /** La abierta, o `null` si la abre la app. */
      number: casilla === "closed" ? null : (casilla?.number ?? null),
      /** El Usuario cerró la que había: no se abre ninguna. */
      isClosed: casilla === "closed",
      press: pressCasilla,
      keep: (number: number) => dispatch({ type: "keep", number }),
    },
  };
}
