import { animesNuevosPath, animesNuevos as animesNuevosSchema } from "@rice-anime/shared";
import { type AnimesNuevosState, noAnimesNuevos } from "../shared/animes-nuevos.ts";
import { readJson } from "./api-client.ts";
import {
  type AvisosAnimesNuevosOptions,
  createAvisosAnimesNuevos,
} from "./avisos-animes-nuevos.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface AnimesNuevosOptions extends Pick<Session, "request"> {
  avisos: AvisosAnimesNuevosOptions;
  onChange(state: AnimesNuevosState): void;
}

/** Los Animes nuevos del Usuario, que guarda la API. Nunca visita un Sitio: eso lo hace la Revisión. */
export function createAnimesNuevos({ request, onChange, ...options }: AnimesNuevosOptions) {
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

  async function reload() {
    if (await loader.load()) avisos.listed(loader.getState().animes ?? []);
  }

  return {
    getState: loader.getState,
    /** Los vuelve a pedir; por ejemplo, porque terminó una Revisión. Termina cuando ya se saben. */
    reload,

    /** Se completó una Revisión, aquí o en otro Dispositivo: de lo que traiga la próxima carga se avisa. */
    revisionCompleted: avisos.revisionCompleted,

    /** El Usuario volvió a la ventana, y ve los que se cargaron sin ella. */
    windowFocused: () => avisos.seen(loader.getState().animes ?? []),

    /** Los que sigue. Si los deja de seguir pueden volver a la lista, y no son una noticia. */
    followed: avisos.seen,

    /** Se activó "Avisar de Animes nuevos". */
    avisosEnabled() {
      avisos.enabled();
      void reload();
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
