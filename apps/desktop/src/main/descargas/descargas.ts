import { basename } from "node:path";
import {
  type AnimeEnCola,
  animeDescargas,
  animeDescargasPath,
  animeSlug,
  type DescargaReport,
  type SolicitudKind,
  solicitud,
  solicitudesPath,
} from "@rice-anime/shared";
import {
  type DescargasState,
  type EpisodioDescarga,
  type FalloReason,
  noDescargas,
  type Terminadas,
} from "../../shared/descargas.ts";
import { json, readJson } from "../api-client.ts";
import type { Session, SignedInSession } from "../session.ts";
import { createCola, withoutEpisodios } from "./cola.ts";
import type { Comprobar } from "./comprobacion.ts";
import type { Descargar } from "./descargar.ts";
import { createGestor, type DescargaFinal, type Esperas, type NoticedCause } from "./gestor.ts";
import type { EpisodioEnCola } from "./intento.ts";
import type { AnimeNames } from "./nombres.ts";
import { createRegistro } from "./registro.ts";

export interface DescargasOptions extends Pick<Session, "request"> {
  descargar: Descargar;
  comprobar: Comprobar;
  esperas?: Esperas;
  /** Donde se guarda el registro de este Usuario. */
  registroFile: string;
  /** Donde se guarda lo que le toca. */
  colaFile: string;
  /** Un Episodio se bajó bien. */
  notifyDownloaded(episodio: EpisodioDescarga): void;
  /** Falló en todos sus intentos. */
  notifyFailed(episodio: EpisodioDescarga, reason: FalloReason): void;
  /** La cola quedó parada. */
  notifyWaiting(cause: NoticedCause): void;
  onChange(state: DescargasState): void;
}

/** Las Descargas de un Usuario en esta PC: baja sola lo que le toca, y lo registra en la API. */
export function createDescargas(options: DescargasOptions) {
  const { request, descargar, comprobar, esperas, registroFile, colaFile, onChange } = options;
  const cola = createCola({
    file: colaFile,
    request,
    onChange: () => {
      gestor.setQueue(pending().flatMap(toEpisodios));
      emit();
    },
  });
  const registro = createRegistro({ file: registroFile, request, onSent: cola.remove });
  const gestor = createGestor({
    descargar,
    esperas,
    onChange: () => emit(),
    onWaiting: options.notifyWaiting,
    onFinished: (episodio, final, { startedAt, attempts }) => {
      const { slug, number, title, startEpisodio } = episodio;
      registro.add({
        title,
        startEpisodio,
        path: final.status === "completed" ? final.path : null,
        fallo: final.status === "failed" ? final.fallo : null,
        resolution: final.status === "completed" ? final.resolution : null,
        finishedAt: new Date().toISOString(),
        report: {
          slug,
          number,
          result: final.status,
          ...reportOf(final),
          attempts,
          startedAt: startedAt.toISOString(),
        },
      });
      // Una carpeta que ya tenía cien Episodios no puede dar cien avisos.
      if (final.status === "completed" && final.videoServer !== null) {
        options.notifyDownloaded(episodio);
      }
      if (final.status === "failed") options.notifyFailed(episodio, final.fallo.reason);
    },
  });
  let terminadas = registro.getShown();
  let version = registro.getVersion();
  /** Los Animes de los que ya se vio lo que registró la API. */
  const restored = new Set<string>();
  let isDisposed = false;

  /** Lo que toca y todavía no terminó. */
  const pending = () => withoutEpisodios(cola.getState().cola ?? [], registro.isUnsent);

  function getState(): DescargasState {
    const current = gestor.getCurrent();
    const isCurrent = (slug: string, number: number) =>
      slug === current?.slug && number === current.number;
    const state = cola.getState();
    const left = withoutEpisodios(pending(), isCurrent);
    const queued = new Map(left.map(({ slug, episodios }) => [slug, new Set(episodios)]));
    /** No volvió a la cola. */
    const isStill = ({ slug, number }: EpisodioDescarga) =>
      !isCurrent(slug, number) && !queued.get(slug)?.has(number);
    return {
      ...state,
      cola: state.cola && left,
      current,
      version,
      exitosas: terminadas.exitosas.filter(isStill),
      fallidas: terminadas.fallidas.filter(isStill),
      canceladas: terminadas.canceladas.filter(isStill),
    };
  }

  function emit() {
    if (isDisposed) return;
    // El avance llega varias veces por segundo, y no cambia lo que ya terminó.
    if (registro.getVersion() !== version) {
      version = registro.getVersion();
      terminadas = registro.getShown();
    }
    onChange(getState());
  }

  /** Comprueba que los archivos de las exitosas, o solo las de un Anime, sigan en su sitio. */
  async function check(slug?: string) {
    for (const exitosas of registro.getExitosas(slug)) {
      const last = exitosas.at(-1);
      if (!last || isDisposed) return;
      const vistos = await comprobar(
        { slug: last.report.slug, title: last.title },
        exitosas.map(({ path, report: { number, sizeBytes } }) => ({
          number,
          name: path && basename(path),
          sizeBytes,
        })),
      );
      // Sin la Carpeta raíz, tampoco se sabrá nada de los demás.
      if (!vistos) break;
      registro.setVistos(exitosas, vistos);
    }
    if (registro.getVersion() !== version) emit();
  }

  /** Pide a la API lo que registró de un Anime, por si aquí se perdió algo. */
  async function restore(anime: AnimeNames) {
    if (restored.has(anime.slug)) return;
    restored.add(anime.slug);
    try {
      const response = await request(animeDescargasPath(anime.slug));
      const registradas = await readJson(response, animeDescargas);
      if (isDisposed) return;
      registro.restore(anime, registradas);
      await check(anime.slug);
    } catch (error) {
      // Se vuelve a intentar la próxima vez que se abra.
      restored.delete(anime.slug);
      console.error(`No se pudo comprobar el registro de ${anime.slug}:`, error);
    }
  }

  return {
    getState,
    reload: cola.reload,
    synced: cola.synced,
    /** Vuelve a probar lo que esperaba; por ejemplo, porque cambió la Carpeta raíz. */
    resume() {
      gestor.resume();
      check();
    },
    /** Detiene la que está en curso y no empieza más. */
    stop: () => gestor.setQueue([]),
    /** El Usuario cancela la que está en curso, si es esa. */
    cancel: (slug: string, number: number) => gestor.cancel({ slug, number }),

    /** Todo lo que terminó de un Anime, recién comprobado en el disco. */
    async getAnime(slug: string, title: string): Promise<Terminadas> {
      const anime = { slug: animeSlug.parse(slug), title: String(title) };
      restore(anime);
      await check(slug);
      return registro.getAnime(slug);
    },

    /** "Reintentar" o "Volver a descargar" un Episodio. Devuelve si se pudo pedir a la API. */
    async ask(slug: string, number: number, kind: SolicitudKind): Promise<boolean> {
      const wanted = solicitud.parse({ slug, number, kind });
      // Si la API se entera después de cómo terminó, creería que ya se atendió.
      await registro.flush();
      if (registro.isUnsent(slug, number)) return false;
      const response = await request(solicitudesPath, json("POST", wanted)).catch(() => null);
      // Aunque la rechace: puede que lo que se ve aquí ya no sea así.
      await cola.reload();
      return response?.ok ?? false;
    },

    sessionChecked(session: SignedInSession) {
      cola.sessionChecked(session);
      if (!session.offline) registro.flush();
      check();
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

function reportOf(
  final: DescargaFinal,
): Pick<DescargaReport, "reason" | "videoServer" | "sizeBytes"> {
  switch (final.status) {
    case "completed": {
      const { videoServer, sizeBytes } = final;
      return { reason: videoServer === null ? "already-on-disk" : null, videoServer, sizeBytes };
    }
    case "failed":
      return { reason: final.fallo.reason, videoServer: final.videoServer, sizeBytes: null };
    case "cancelled":
      return { reason: null, videoServer: null, sizeBytes: null };
  }
}

const toEpisodios = ({ episodios, again, ...anime }: AnimeEnCola): EpisodioEnCola[] =>
  episodios.map((number) => ({ ...anime, number, isAgain: again.includes(number) }));
