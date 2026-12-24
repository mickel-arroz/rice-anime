import { ultimosAgregadosPath, ultimosAgregados as ultimosSchema } from "@rice-anime/shared";
import type { SessionState } from "../shared/ipc.ts";
import type { UltimosAgregadosState } from "../shared/ultimos-agregados.ts";
import { readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session } from "./session.ts";

interface UltimosAgregadosOptions extends Pick<Session, "request"> {
  onChange(state: UltimosAgregadosState): void;
}

const nothing: UltimosAgregadosState = { ultimos: null, failed: false };

/** Los Últimos agregados que guarda la API. Nunca visita jkanime: eso lo hace la Revisión. */
export function createUltimosAgregados({ request, onChange }: UltimosAgregadosOptions) {
  let isSignedIn = false;
  const loader = createLoader({
    nothing,
    name: "Últimos agregados",
    read: async () => ({
      ultimos: await readJson(await request(ultimosAgregadosPath), ultimosSchema),
      failed: false,
    }),
    onChange,
  });

  /** Vuelve a pedir la lista; por ejemplo, porque la leyó una Revisión. */
  const reload = async () => {
    if (isSignedIn) await loader.load();
  };

  return {
    getState: loader.getState,
    reload,

    /**
     * Sigue a la sesión: carga la lista al entrar, y vuelve a probar si no se pudo. Mientras tanto
     * solo la cambia una Revisión, que avisa con `reload`: comprobar la sesión no la pide otra vez.
     */
    sessionChanged(session: SessionState) {
      isSignedIn = session.status === "signed-in";
      if (session.status !== "signed-in") return loader.reset();
      const { ultimos, failed } = loader.getState();
      const isPending = failed || (!ultimos && !loader.isLoading());
      if (isPending && !session.offline) reload();
    },
  };
}
