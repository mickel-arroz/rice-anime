import { type AnimeEnCola, cola as colaSchema, descargasPath } from "@rice-anime/shared";
import { type DescargasState, noDescargas } from "../../shared/descargas.ts";
import { readJson } from "../api-client.ts";
import { createLoader } from "../loader.ts";
import type { Session, SignedInSession } from "../session.ts";

export type ColaState = Pick<DescargasState, "cola" | "syncedAt" | "failed">;

const { cola, syncedAt, failed } = noDescargas;
const noCola: ColaState = { cola, syncedAt, failed };

interface ColaOptions extends Pick<Session, "request"> {
  onChange(state: ColaState): void;
}

/**
 * Las Descargas que le tocan a esta PC. Cada Sincronización las pide a la API: al abrir la app, cada
 * vez que se comprueba la sesión y con "Actualizar". Nunca consulta jkanime.
 */
export function createCola({ request, onChange }: ColaOptions) {
  let isDownloading = false;
  const loader = createLoader({
    nothing: noCola,
    name: "Episodios que tocan",
    read: async () => ({
      cola: await readJson(await request(descargasPath), colaSchema),
      syncedAt: new Date().toISOString(),
      failed: false,
    }),
    onChange,
  });

  /** Vuelve a pedir lo que toca; por ejemplo, porque cambió un Seguimiento o el Catálogo. */
  const reload = async () => {
    if (isDownloading) await loader.load();
  };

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
      if (!isDownloading) return loader.reset();
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}

/** La cola sin esos Episodios, y sin los Animes que se quedan sin ninguno. */
export const withoutEpisodios = (
  cola: AnimeEnCola[],
  isOut: (slug: string, number: number) => boolean,
) =>
  cola
    .map((anime) => ({
      ...anime,
      episodios: anime.episodios.filter((number) => !isOut(anime.slug, number)),
    }))
    .filter(({ episodios }) => episodios.length > 0);
