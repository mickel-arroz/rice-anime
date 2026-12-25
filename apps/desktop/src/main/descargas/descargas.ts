import { basename } from "node:path";
import {
  type AnimeEnCola,
  animeDescargas,
  animeDescargasPath,
  animeSlug,
  faltanPath,
  faltanRequest,
  type SolicitudKind,
  solicitud,
  solicitudesPath,
} from "@rice-anime/shared";
import {
  type DescargaEnCurso,
  type DescargasState,
  type EpisodioDescarga,
  type FalloReason,
  keyOf,
  noDescargas,
} from "../../shared/descargas.ts";
import { json, readJson } from "../api-client.ts";
import type { Session, SignedInSession } from "../session.ts";
import { createCola, withoutEpisodios } from "./cola.ts";
import type { Comprobar } from "./comprobacion.ts";
import type { Descargar } from "./descargar.ts";
import { createGestor, type Esperas, type NoticedCause } from "./gestor.ts";
import type { EpisodioPorBajar } from "./intento.ts";
import type { AnimeNames } from "./nombres.ts";
import { createRegistro } from "./registro.ts";

export interface DescargasOptions extends Pick<Session, "request"> {
  /** Espera a que lo leído de un Anime esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(slug: string): Promise<void>;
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
  /** Cuánto lleva la que está bajando. */
  onProgress(current: DescargaEnCurso): void;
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
    onProgress: options.onProgress,
    onWaiting: options.notifyWaiting,
    onFinished: (episodio, final, { startedAt, attempts }) => {
      registro.add({
        ...episodio,
        ...final,
        attempts,
        startedAt: startedAt.toISOString(),
        finishedAt: new Date().toISOString(),
      });
      // Una carpeta que ya tenía cien Episodios no puede dar cien avisos.
      if (final.status === "completed" && !final.alreadyOnDisk) options.notifyDownloaded(episodio);
      if (final.status === "failed") {
        options.notifyFailed(episodio, final.fallo.reason);
        // Pudo fallar por lo que hay ahora en la carpeta: el archivo de una anterior quizá ya no está.
        check(episodio.slug);
      }
    },
  });
  /** Las del último aviso. */
  let emitted = registro.getTerminadas();
  /** Los Animes de los que ya se vio lo que registró la API. */
  const restored = new Set<string>();
  let isDisposed = false;

  /** Lo que toca y todavía no terminó. */
  const pending = () => withoutEpisodios(cola.getState().cola ?? [], registro.isUnsent);

  function getState(): DescargasState {
    const current = gestor.getCurrent();
    const isCurrent = (slug: string, number: number) =>
      slug === current?.slug && number === current.number;
    const apartados = gestor.getApartados();
    const apart = new Set(apartados.map(keyOf));
    const state = cola.getState();
    const left = withoutEpisodios(
      pending(),
      (slug, number) => isCurrent(slug, number) || apart.has(keyOf({ slug, number })),
    );
    const queued = new Map(
      left.map(({ slug, episodios }) => [slug, new Set(episodios.map(({ number }) => number))]),
    );
    /** No volvió a la cola. */
    const isStill = ({ slug, number }: EpisodioDescarga) =>
      !isCurrent(slug, number) &&
      !apart.has(keyOf({ slug, number })) &&
      !queued.get(slug)?.has(number);
    return {
      ...state,
      cola: state.cola && left,
      apartados,
      current,
      terminadas: registro.getTerminadas().filter(isStill),
    };
  }

  function emit() {
    if (isDisposed) return;
    emitted = registro.getTerminadas();
    onChange(getState());
  }

  /** Comprueba que los archivos de las exitosas, o solo las de un Anime, sigan en su sitio. */
  async function check(slug?: string) {
    for (const exitosas of registro.getExitosas(slug)) {
      const last = exitosas.at(-1);
      if (!last || isDisposed) return;
      const vistos = await comprobar(
        last,
        exitosas.map(({ path, number, sizeBytes }) => ({
          number,
          name: path && basename(path),
          sizeBytes,
        })),
      );
      // Sin la Carpeta raíz, tampoco se sabrá nada de los demás.
      if (!vistos) break;
      registro.setVistos(exitosas, vistos);
    }
    if (registro.getTerminadas() !== emitted) emit();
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

  /** Pide algo a mano a la API, y vuelve a ver qué toca. Devuelve si se pudo pedir. */
  async function post(path: string, wanted: object) {
    const response = await request(path, json("POST", wanted)).catch(() => null);
    // Aunque la rechace: puede que lo que se ve aquí ya no sea así.
    await cola.reload();
    return response?.ok ?? false;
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
    /** Se cierra la app: lo que quede en la cola sigue la próxima vez. */
    stop: gestor.stop,
    /** El Usuario cancela la que está en curso, si es esa. */
    cancel: (slug: string, number: number) => gestor.cancel({ slug, number }),

    /** Comprueba en el disco los archivos de un Anime, y completa lo que aquí se perdiera. */
    async checkAnime(slug: string, title: string) {
      const anime = { slug: animeSlug.parse(slug), title: String(title) };
      await Promise.all([restore(anime), check(slug)]);
    },

    /**
     * "Reintentar", "Volver a descargar" o "Descargar también aquí" un Episodio. Devuelve si se pudo
     * pedir a la API.
     */
    async ask(slug: string, number: number, kind: SolicitudKind): Promise<boolean> {
      const wanted = solicitud.parse({ slug, number, kind });
      // Si la API se entera después de cómo terminó, creería que ya se atendió.
      await registro.flush();
      if (registro.isUnsent(slug, number)) return false;
      return post(solicitudesPath, wanted);
    },

    /** "Descargar los que faltan aquí" de un Anime. Devuelve si se pudo pedir a la API. */
    async askFaltan(slug: string): Promise<boolean> {
      const wanted = faltanRequest.parse({ slug });
      // La API pide los que conoce: antes tiene que saber cuáles hay, y cuáles ya bajaron aquí.
      const [isSaved] = await Promise.all([
        options.ensureSaved(wanted.slug).then(
          () => true,
          () => false,
        ),
        registro.flush(),
      ]);
      if (!isSaved || registro.hasUnsent(wanted.slug)) return false;
      return post(faltanPath, wanted);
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

const toEpisodios = ({ episodios, ...anime }: AnimeEnCola): EpisodioPorBajar[] =>
  episodios.map(({ number, isAgain }) => ({ ...anime, number, isAgain }));
