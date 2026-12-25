import { animesNuevosPath, animesNuevos as animesNuevosSchema } from "@rice-anime/shared";
import { type AnimesNuevosState, noAnimesNuevos } from "../shared/animes-nuevos.ts";
import { readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface AnimesNuevosOptions extends Pick<Session, "request"> {
  onChange(state: AnimesNuevosState): void;
}

/** Los Animes nuevos del Usuario, que guarda la API. Nunca visita un Sitio: eso lo hace la Revisión. */
export function createAnimesNuevos({ request, onChange }: AnimesNuevosOptions) {
  const loader = createLoader({
    nothing: noAnimesNuevos,
    name: "Animes nuevos",
    read: async () => ({
      animes: await readJson(await request(animesNuevosPath), animesNuevosSchema),
      failed: false,
    }),
    onChange,
  });

  return {
    getState: loader.getState,
    /** Los vuelve a pedir; por ejemplo, porque terminó una Revisión. Termina cuando ya se saben. */
    reload: loader.load,

    /**
     * Cada vez que la sesión se comprueba con la API: algunos dejan de ser nuevos, y otros se siguieron en
     * otro Dispositivo. Sin conexión conserva los últimos que cargó.
     */
    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}
