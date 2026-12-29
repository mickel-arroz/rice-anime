import {
  type AnimeNuevo,
  animeNuevo,
  animesNuevosPath,
  animesNuevos as animesNuevosSchema,
  type DescarteRequest,
  descartesPath,
  fichaKey,
} from "@rice-anime/shared";
import {
  type AnimesNuevosState,
  noAnimesNuevos,
  withAnime,
  withoutAnime,
} from "../shared/animes-nuevos.ts";
import type { VistosState } from "../shared/vistos.ts";
import { ApiError, json, readJson } from "./api-client.ts";
import {
  type AvisosAnimesNuevosOptions,
  createAvisosAnimesNuevos,
} from "./avisos-animes-nuevos.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface AnimesNuevosOptions extends Pick<Session, "request"> {
  avisos: AvisosAnimesNuevosOptions;
  /** Los suyos: salen en la lista, pero no se avisa de ellos. `loaded` espera a que se conozcan. */
  vistos: { getState(): Pick<VistosState, "vistos">; loaded(): Promise<void> };
  /** No se pudo guardar un cambio: puede que ya no haya conexión, o que sí se guardara. */
  onFailure(): void;
  onChange(state: AnimesNuevosState): void;
}

/** Los Animes nuevos del Usuario, que guarda la API. Nunca visita un Sitio: eso lo hace la Revisión. */
export function createAnimesNuevos(options: AnimesNuevosOptions) {
  const { request, vistos, onFailure, onChange } = options;
  const avisos = createAvisosAnimesNuevos(options.avisos);
  const loader = createLoader({
    nothing: noAnimesNuevos,
    name: "Animes nuevos",
    read: async () => ({
      animes: await readJson(await request(animesNuevosPath), animesNuevosSchema),
      failed: false,
    }),
    onChange,
  });

  /** Las Revisiones completadas de las que se supo. */
  let revisiones = 0;

  async function reload() {
    const before = revisiones;
    if (!(await loader.load())) return;
    await vistos.loaded();
    // Se completó otra mientras tanto: esta lista puede ser de antes, y de lo suyo avisa la que ya se pidió.
    if (revisiones !== before) return;
    const { animes } = loader.getState();
    // `null` si mientras tanto salió el Usuario.
    if (animes) avisos.listed(animes, vistos.getState().vistos);
  }

  /** El último cambio de cada Anime que todavía se está guardando. */
  const saving = new Map<string, Promise<boolean>>();

  /** Lo guarda en la API y lo aplica a la lista. Devuelve si se pudo. */
  async function saveDescartado(anime: AnimeNuevo, isDiscarded: boolean) {
    try {
      const body: DescarteRequest = { fichas: anime.fichas, isDiscarded };
      const response = await request(descartesPath, json("PUT", body));
      if (!response.ok) throw new ApiError(response.status);
    } catch (error) {
      console.error(`No se pudo guardar el descarte de ${fichaKey(anime)}:`, error);
      onFailure();
      return false;
    }
    const change = isDiscarded ? withoutAnime : withAnime;
    const mustReload = loader.applySaved((state) =>
      state.animes ? { ...state, animes: change(state.animes, anime) } : state,
    );
    if (mustReload) void reload();
    return true;
  }

  return {
    getState: loader.getState,
    /** Los vuelve a pedir; por ejemplo, porque se siguió uno. Termina cuando ya se saben. */
    reload,

    /** Se completó una Revisión, aquí o en otro Dispositivo: los vuelve a pedir, y avisa de los que traiga. */
    revisionCompleted() {
      revisiones++;
      avisos.revisionCompleted();
      return reload();
    },

    /** El Usuario volvió a la ventana, y ve los que se cargaron sin ella. */
    windowFocused: () => avisos.seen(loader.getState().animes ?? []),

    /** Los que sigue. Si los deja de seguir pueden volver a la lista, y no son una noticia. */
    followed: avisos.seen,

    /**
     * Descarta un Anime nuevo, o lo deshace. Devuelve si se pudo guardar. Los cambios de un mismo Anime van
     * uno detrás de otro, en el orden en que se pidieron.
     */
    async setDescartado(wanted: AnimeNuevo, isDiscarded: boolean) {
      // Llega por IPC: el tipo no garantiza el valor.
      const anime = animeNuevo.parse(wanted);
      avisos.seen([anime]);
      const key = fichaKey(anime);
      const previous = saving.get(key);
      const current = (async () => {
        await previous;
        return saveDescartado(anime, isDiscarded);
      })();
      saving.set(key, current);
      const saved = await current;
      if (saving.get(key) === current) saving.delete(key);
      return saved;
    },

    /**
     * Cada vez que la sesión se comprueba con la API: algunos dejan de ser nuevos, y otros se siguieron en
     * otro Dispositivo. Sin conexión conserva los últimos que cargó.
     */
    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      if (!offline) void reload();
    },

    dispose: loader.dispose,
  };
}
