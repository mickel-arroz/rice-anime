import { countdownTickMs, type FichaRef, type SolicitudKind } from "@rice-anime/shared";
import { type Dispatch, type SetStateAction, useState } from "react";
import type { CarpetaChoice } from "../../shared/ajustes.ts";
import {
  type DescargaEnCurso,
  type DescargasState,
  type EpisodioRef,
  noDescargas,
} from "../../shared/descargas.ts";
import { type EnCursoContext, enCursoInfo, withProgress } from "./descarga-en-curso.ts";
import { askFailures } from "./messages.ts";
import { useMainState } from "./useMainState.ts";
import { useNow } from "./useNow.ts";

/** Los cambios de las Descargas y, aparte, el avance de la que está en curso. */
function subscribeDescargas(setState: Dispatch<SetStateAction<DescargasState>>) {
  const { onDescargasChange, onDescargaProgress } = window.riceAnime;
  const stops = [
    onDescargasChange(setState),
    onDescargaProgress((progress) => setState((state) => withProgress(state, progress))),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

/**
 * Las Descargas de esta PC, al día, y lo que se les puede pedir. `onUnusableFolder`: se pidió algo y la Carpeta
 * raíz no sirve. Con la que se acaba de elegir, si es esa; si no, es la que ya había.
 */
export function useDescargas(onUnusableFolder: (rejected: CarpetaChoice | null) => void) {
  const state = useMainState(subscribeDescargas, window.riceAnime.getDescargas, noDescargas);
  const [isSyncing, setSyncing] = useState(false);
  const [isAsking, setAsking] = useState(false);
  /** Lo último que se pidió, si no se pudo: de qué Ficha, y qué se dice. */
  const [askFailed, setAskFailed] = useState<{ ficha: FichaRef; text: string } | null>(null);

  async function sync() {
    setSyncing(true);
    // Si falla, ya lo dice el estado, o que no hay conexión.
    await window.riceAnime.sync().catch(() => {});
    setSyncing(false);
  }

  /** Hay una Carpeta raíz que sirve. Si nunca se eligió, antes la pide. */
  async function ensureFolder() {
    const carpeta = await window.riceAnime.getCarpetaRaiz();
    if (carpeta) {
      // Por ejemplo, está en un disco sin conectar.
      if (carpeta.problem !== null) onUnusableFolder(null);
      return carpeta.problem === null;
    }
    const choice = await window.riceAnime.chooseCarpetaRaiz();
    if (choice.status === "rejected") onUnusableFolder(choice);
    return choice.status === "chosen";
  }

  /** Pide algo de un Anime. Sin dónde guardarlo, no pide nada. Devuelve si quedó pedido. */
  async function askWith(
    ficha: FichaRef,
    kind: keyof typeof askFailures,
    send: () => Promise<boolean>,
  ) {
    setAsking(true);
    setAskFailed(null);
    const result = await ensureFolder()
      .then(async (hasFolder) => (hasFolder ? ((await send()) ? "asked" : "failed") : "no-folder"))
      .catch(() => "failed");
    setAsking(false);
    if (result === "failed") setAskFailed({ ficha, text: askFailures[kind] });
    return result === "asked";
  }

  return {
    ...state,
    isSyncing,
    sync,
    isAsking,
    askFailed,
    /** El Usuario ya vio que no se pudo pedir, o pasó a otra cosa. */
    dismissAskFailure: () => setAskFailed(null),

    /** "Reintentar", "Volver a descargar" o "Descargar también aquí" un Episodio. */
    ask: (episodio: EpisodioRef, kind: SolicitudKind) =>
      askWith(episodio, kind, () => window.riceAnime.askDescarga(episodio, kind)),

    /** Los Episodios sueltos que se eligieron de un Anime. */
    askSueltos: (ficha: FichaRef, numbers: number[]) =>
      askWith(ficha, "sueltos", () => window.riceAnime.askSueltos(ficha, numbers)),

    /** "Descargar los que faltan aquí" de un Anime. */
    askFaltan: (ficha: FichaRef) =>
      askWith(ficha, "faltan", () => window.riceAnime.askFaltan(ficha)),

    /** Volver a descargar los que salieron de una Ficha que ya no es de ese Anime. */
    redownloadQuitadas: (ficha: FichaRef, numbers: number[]) =>
      askWith(ficha, "quitadas", () => window.riceAnime.redownloadQuitadas(ficha, numbers)),

    /** O dejarlos como están. */
    keepQuitadas: (ficha: FichaRef) => window.riceAnime.keepQuitadas(ficha),
  };
}

export type Descargas = ReturnType<typeof useDescargas>;

/** Lo que se dice de la Descarga en curso, si la hay. */
export function useEnCursoInfo(
  current: DescargaEnCurso | null,
  context: Omit<EnCursoContext, "now">,
) {
  // Solo la cuenta atrás de un reintento cambia cada segundo.
  const now = useNow(current?.stage.name === "retrying" ? countdownTickMs : undefined);
  return current && enCursoInfo(current, { ...context, now });
}
