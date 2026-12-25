import { ultimosAgregadosPath, ultimosAgregados as ultimosSchema } from "@rice-anime/shared";
import { noUltimosAgregados, type UltimosAgregadosState } from "../shared/ultimos-agregados.ts";
import { readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface UltimosAgregadosOptions extends Pick<Session, "request"> {
  onChange(state: UltimosAgregadosState): void;
}

/** Los Últimos agregados que guarda la API. Nunca visita un Sitio: eso lo hace la Revisión. */
export function createUltimosAgregados({ request, onChange }: UltimosAgregadosOptions) {
  const loader = createLoader({
    nothing: noUltimosAgregados,
    name: "Últimos agregados",
    read: async () => ({
      ultimos: await readJson(await request(ultimosAgregadosPath), ultimosSchema),
      failed: false,
    }),
    onChange,
  });

  return {
    getState: loader.getState,
    /** Vuelve a pedir la lista; por ejemplo, porque la leyó una Revisión. */
    reload: loader.load,

    /**
     * Carga la lista al entrar, y vuelve a probar si no se pudo. Mientras tanto solo la cambia una
     * Revisión, que avisa con `reload`: comprobar la sesión no la pide otra vez.
     */
    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      const { ultimos, failed } = loader.getState();
      const isPending = failed || (!ultimos && !loader.isLoading());
      if (isPending && !offline) loader.load();
    },

    dispose: loader.dispose,
  };
}
