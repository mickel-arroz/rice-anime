import {
  type AnimeEnCola,
  animeEnCola,
  cola as colaSchema,
  descargasPath,
  type EpisodioEnCola,
  fichaRef,
} from "@rice-anime/shared";
import { z } from "zod";
import {
  type DescargasState,
  type EpisodioRef,
  keyOf,
  noDescargas,
} from "../../shared/descargas.ts";
import { readJson } from "../api-client.ts";
import { conFichaDeF5 } from "../datos-de-f5.ts";
import { createJsonFile } from "../json-file.ts";
import { createLoader } from "../loader.ts";
import type { Session, SignedInSession } from "../session.ts";

/** La que guardó una versión anterior no dice las Fichas de cada Anime: solo se sabe la suya. */
const guardada = z.array(
  z.preprocess((anime) => {
    const ficha = fichaRef.safeParse(anime);
    return ficha.success ? { fichas: [ficha.data], ...(anime as object) } : anime;
  }, animeEnCola),
);

export type ColaState = Pick<DescargasState, "cola" | "syncedAt" | "failed">;

const { cola, syncedAt, failed } = noDescargas;
const noCola: ColaState = { cola, syncedAt, failed };

interface ColaOptions extends Pick<Session, "request"> {
  /** Donde se guarda la de este Usuario, por si la API falla la próxima vez que se abra la app. */
  file: string;
  onChange(state: ColaState): void;
}

/**
 * Las Descargas que le tocan a esta PC: si no descarga sola, lo que se le pidió a mano. Cada
 * Sincronización las pide a la API: al abrir la app, cada vez que se comprueba la sesión y con
 * "Actualizar". Nunca consulta un Sitio.
 */
export function createCola({ file, request, onChange }: ColaOptions) {
  const saved = createJsonFile<AnimeEnCola[]>(file, conFichaDeF5(guardada), []);
  let isDownloading = false;
  /** Lo que toca ahora. Lo que se sabía puede ser de antes de desactivar la descarga. */
  const onlyWanted = (cola: AnimeEnCola[]) => (isDownloading ? cola : onlyRequested(cola));

  const save = (next: AnimeEnCola[]) => {
    if (isSame(next, saved.get())) return;
    try {
      saved.set(next);
    } catch (error) {
      console.error("No se pudo guardar la cola:", error);
    }
  };

  async function read(): Promise<ColaState> {
    try {
      const cola = onlyWanted(await readJson(await request(descargasPath), colaSchema));
      return { cola, syncedAt: new Date().toISOString(), failed: false };
    } catch (error) {
      const known = onlyWanted(saved.get());
      // Todavía no se sabía nada: sigue con lo de la última vez, si quedaba algo.
      if (loader.getState().cola || known.length === 0) throw error;
      console.error("No se pudo comprobar qué toca, y se sigue con lo guardado:", error);
      return { ...noCola, cola: known, failed: true };
    }
  }

  const loader = createLoader({
    nothing: noCola,
    name: "Episodios que tocan",
    read,
    onChange: (state) => {
      if (state.cola) save(state.cola);
      onChange(state);
    },
  });

  /** Vuelve a pedir lo que toca; por ejemplo, porque cambió un Seguimiento o el Catálogo. */
  const reload = () => loader.load();

  return {
    getState: loader.getState,
    /** Esta PC baja sola lo que le toca, y no solo lo que se le pide a mano. */
    isDownloading: () => isDownloading,
    reload,

    /** Espera a que termine la Sincronización en curso, si la hay. */
    synced: loader.loaded,

    /**
     * La API ya registró esas Descargas: dejan de tocar sin esperar a la siguiente Sincronización. Cada una
     * viene con todas las Fichas de su Anime.
     */
    remove(episodios: EpisodioRef[]) {
      const removed = new Set(episodios.map(keyOf));
      const isLoading = loader.isLoading();
      loader.applySaved((state) =>
        state.cola
          ? { ...state, cola: withoutEpisodios(state.cola, (one) => removed.has(keyOf(one))) }
          : state,
      );
      // La que se está cargando pudo salir de la API antes que el registro.
      if (isLoading) reload();
    },

    sessionChecked({ dispositivo, offline }: Pick<SignedInSession, "dispositivo" | "offline">) {
      isDownloading = dispositivo.downloadsSince !== null;
      if (!isDownloading) {
        // Sin esperar a la API: lo que ya no toca se detiene enseguida.
        save(onlyWanted(saved.get()));
        const state = loader.getState();
        const cola = state.cola && onlyWanted(state.cola);
        if (!isSame(cola, state.cola)) loader.setState({ ...state, cola });
      }
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}

const isSame = (a: AnimeEnCola[] | null, b: AnimeEnCola[] | null) =>
  JSON.stringify(a) === JSON.stringify(b);

/** La cola con solo los Episodios que cumplen `isIn`, y sin los Animes que se quedan sin ninguno. */
export const filterEpisodios = (
  cola: AnimeEnCola[],
  isIn: (episodio: EpisodioEnCola & EpisodioRef) => boolean,
) =>
  cola
    .map((anime) => ({
      ...anime,
      episodios: anime.episodios.filter((episodio) =>
        isIn({ ...episodio, sitio: anime.sitio, slug: anime.slug }),
      ),
    }))
    .filter(({ episodios }) => episodios.length > 0);

/** Solo lo que se pidió a mano. */
const onlyRequested = (cola: AnimeEnCola[]) =>
  filterEpisodios(cola, ({ isRequested }) => isRequested);

/** La cola sin esos Episodios. */
export const withoutEpisodios = (cola: AnimeEnCola[], isOut: (episodio: EpisodioRef) => boolean) =>
  filterEpisodios(cola, (episodio) => !isOut(episodio));
