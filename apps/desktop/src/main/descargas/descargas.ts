import type { AnimeEnCola } from "@rice-anime/shared";
import { type DescargasState, type EpisodioDescarga, noDescargas } from "../../shared/descargas.ts";
import type { Session, SignedInSession } from "../session.ts";
import { createCola, withoutEpisodios } from "./cola.ts";
import type { Descargar } from "./descargar.ts";
import { createGestor } from "./gestor.ts";
import { createRegistro } from "./registro.ts";

export interface DescargasOptions extends Pick<Session, "request"> {
  descargar: Descargar;
  /** Donde se guarda el registro de este Usuario. */
  registroFile: string;
  /** Un Episodio se bajó bien. */
  notifyDownloaded(episodio: EpisodioDescarga): void;
  onChange(state: DescargasState): void;
}

/** Las Descargas de un Usuario en esta PC: baja sola lo que le toca, y lo registra en la API. */
export function createDescargas(options: DescargasOptions) {
  const { request, descargar, registroFile, notifyDownloaded, onChange } = options;
  const cola = createCola({
    request,
    onChange: () => {
      gestor.setQueue(pending().flatMap(toEpisodios));
      emit();
    },
  });
  const registro = createRegistro({ file: registroFile, request, onSent: cola.remove });
  const gestor = createGestor({
    descargar,
    onChange: () => emit(),
    onCompleted: (episodio, { path, sizeBytes, videoServer, resolution }, startedAt) => {
      const { slug, number, title, startEpisodio } = episodio;
      registro.add({
        title,
        startEpisodio,
        path,
        resolution,
        finishedAt: new Date().toISOString(),
        report: {
          slug,
          number,
          result: "completed",
          reason: videoServer === null ? "already-on-disk" : null,
          videoServer,
          attempts: 1,
          sizeBytes,
          startedAt: startedAt.toISOString(),
        },
      });
      // Una carpeta que ya tenía cien Episodios no puede dar cien avisos.
      if (videoServer !== null) notifyDownloaded(episodio);
    },
  });
  let recent = registro.recent();
  let isDisposed = false;

  /** Lo que toca y todavía no se bajó. */
  const pending = () => withoutEpisodios(cola.getState().cola ?? [], registro.isUnsent);

  function getState(): DescargasState {
    const current = gestor.getCurrent();
    const isCurrent = (slug: string, number: number) =>
      slug === current?.slug && number === current.number;
    const state = cola.getState();
    return {
      ...state,
      cola: state.cola && withoutEpisodios(pending(), isCurrent),
      current,
      recent,
    };
  }

  function emit() {
    if (isDisposed) return;
    // El avance llega varias veces por segundo, y no cambia lo que ya terminó.
    if (gestor.getCurrent()?.stage.name !== "downloading") recent = registro.recent();
    onChange(getState());
  }

  return {
    getState,
    reload: cola.reload,
    synced: cola.synced,
    /** Vuelve a probar lo que esperaba; por ejemplo, porque cambió la Carpeta raíz. */
    resume: gestor.resume,
    /** Detiene la que está en curso y no empieza más. */
    stop: () => gestor.setQueue([]),

    sessionChecked(session: SignedInSession) {
      cola.sessionChecked(session);
      if (!session.offline) registro.flush();
    },

    dispose() {
      registro.dispose();
      cola.dispose();
      gestor.setQueue([]);
      isDisposed = true;
      onChange(noDescargas);
    },
  };
}

const toEpisodios = ({ episodios, ...anime }: AnimeEnCola): EpisodioDescarga[] =>
  episodios.map((number) => ({ ...anime, number }));
