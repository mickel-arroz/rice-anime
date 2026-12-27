import { isSpecial, type Seguimiento } from "@rice-anime/shared";
import { useState } from "react";
import {
  type AnimeElegible,
  choiceOf,
  type EstaPc,
  planStart,
  type StartChoice,
  type StartPlans,
} from "./episodio-inicio.ts";

/** Se elige para empezar a seguir el Anime, o para cambiar el inicio del que ya sigue. */
export type EleccionKind = "follow" | "change";

interface ElegirInicioOptions extends Omit<EstaPc, "followedAt"> {
  anime: AnimeElegible;
  /** Su lista se leyó completa alguna vez. Si no, no se sabe entre cuáles se elige. */
  canChoose: boolean;
  seguimiento: Seguimiento | undefined;
}

/** La elección que está a la vista. */
export interface Eleccion {
  kind: EleccionKind;
  plans: StartPlans;
  /** El que tiene, si lo está cambiando. */
  current: Seguimiento | undefined;
}

export type ElegirInicio = ReturnType<typeof useElegirInicio>;

/**
 * Desde cuándo se sigue un Anime: la única elección, para empezar a seguirlo y para cambiar su inicio. Recuerda
 * también qué casilla está abierta, porque es la que se propone si la pulsó el Usuario.
 */
export function useElegirInicio(options: ElegirInicioOptions) {
  const { anime, canChoose, seguimiento, ...pc } = options;
  /** `isPressed`: la pulsó el Usuario. Si no, solo sigue abierta porque hizo algo en ella. */
  const [casilla, setCasilla] = useState<{ number: number; isPressed: boolean } | null>(null);
  const [open, setOpen] = useState<{ kind: EleccionKind; choice: StartChoice } | null>(null);
  /** La última que hubo: al salir de ella, el foco vuelve a su botón. */
  const [last, setLast] = useState<EleccionKind | null>(null);

  const start = (kind: EleccionKind, choice: StartChoice) => {
    setOpen({ kind, choice });
    setLast(kind);
  };
  const choose = (choice: Partial<StartChoice>) =>
    setOpen((open) => open && { ...open, choice: { ...open.choice, ...choice } });

  const eleccion = (): Eleccion | null => {
    // Si otro Dispositivo lo siguió, o lo dejó de ver, ya no viene al caso.
    if (!open || !canChoose || (open.kind === "change") !== (seguimiento !== undefined))
      return null;
    const followedAt = seguimiento?.createdAt ?? null;
    return {
      kind: open.kind,
      plans: planStart(anime, { ...pc, followedAt }, open.choice),
      current: seguimiento,
    };
  };

  return {
    /** `null` si no se está eligiendo. */
    eleccion: eleccion(),

    /** Empieza a elegir desde cuándo seguirlo: propone la casilla que pulsó o, si no, el último. */
    follow() {
      const isProposed = casilla?.isPressed && !isSpecial(casilla.number);
      start("follow", { option: "from", from: isProposed ? casilla.number : null });
    },

    /** Empieza a elegir otro inicio, desde el que tiene. */
    change() {
      if (!seguimiento) return;
      const last = anime.episodios.findLast(({ number }) => !isSpecial(number));
      start("change", choiceOf(seguimiento.startEpisodio, last?.number ?? null));
    },

    pickOption: (option: StartChoice["option"]) => choose({ option }),
    pickEpisodio: (from: number) => choose({ option: "from", from }),
    close: () => setOpen(null),

    /** Se acaba de salir de cambiar el inicio. */
    isBackFromChange: open === null && last === "change",

    casilla: {
      /** La abierta, o `null` si la abre la app. */
      number: casilla?.number ?? null,
      press: (number: number) => setCasilla({ number, isPressed: true }),
      /** Hizo algo en ella sin pulsarla: que no salte a otra. */
      keep: (number: number) =>
        setCasilla((open) => (open?.number === number ? open : { number, isPressed: false })),
    },
  };
}
