import { type AnimeEnCola, cola as colaSchema, descargasPath } from "@rice-anime/shared";
import { type DescargasState, noDescargas } from "../../shared/descargas.ts";
import { readJson } from "../api-client.ts";
import { createJsonFile } from "../json-file.ts";
import { createLoader } from "../loader.ts";
import type { Session, SignedInSession } from "../session.ts";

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
 * "Actualizar". Nunca consulta jkanime.
 */
export function createCola({ file, request, onChange }: ColaOptions) {
  const saved = createJsonFile<AnimeEnCola[]>(file, colaSchema, []);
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
    reload,

    /** Espera a que termine la Sincronización en curso, si la hay. */
    synced: loader.loaded,

    /** La API ya registró esa Descarga: deja de tocar sin esperar a la siguiente Sincronización. */
    remove(slug: string, number: number) {
      const state = loader.getState();
      if (state.cola) {
        const isIt = (one: string, episodio: number) => one === slug && episodio === number;
        loader.setState({ ...state, cola: withoutEpisodios(state.cola, isIt) });
      }
      // La que se está cargando pudo salir de la API antes que el registro.
      if (loader.isLoading()) reload();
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

/** Solo lo que se pidió a mano. */
const onlyRequested = (cola: AnimeEnCola[]) =>
  cola
    .filter(({ requested }) => requested.length > 0)
    .map(({ again, requested, ...anime }) => ({
      ...anime,
      episodios: requested,
      again: again.filter((number) => requested.includes(number)),
      requested,
    }));

/** La cola sin esos Episodios, y sin los Animes que se quedan sin ninguno. */
export const withoutEpisodios = (
  cola: AnimeEnCola[],
  isOut: (slug: string, number: number) => boolean,
) =>
  cola
    .map((anime) => ({
      ...anime,
      episodios: anime.episodios.filter((number) => !isOut(anime.slug, number)),
      again: anime.again.filter((number) => !isOut(anime.slug, number)),
      requested: anime.requested.filter((number) => !isOut(anime.slug, number)),
    }))
    .filter(({ episodios }) => episodios.length > 0);
