import { ultimosAgregadosPath, ultimosAgregados as ultimosSchema } from "@rice-anime/shared";
import type { SessionState } from "../shared/ipc.ts";
import type { UltimosAgregadosState } from "../shared/ultimos-agregados.ts";
import { readJson } from "./api-client.ts";
import type { Session } from "./session.ts";

interface UltimosAgregadosOptions extends Pick<Session, "request"> {
  onChange(state: UltimosAgregadosState): void;
}

const nothing: UltimosAgregadosState = { ultimos: null, failed: false };

/** Los Últimos agregados que guarda la API. Nunca visita jkanime: eso lo hace la Revisión. */
export function createUltimosAgregados({ request, onChange }: UltimosAgregadosOptions) {
  let state = nothing;
  let isSignedIn = false;
  /** La carga en curso. Otra posterior, o cerrar sesión, la dejan sin efecto. */
  let loading: symbol | null = null;

  const setState = (next: UltimosAgregadosState) => {
    state = next;
    onChange(next);
  };

  /** Vuelve a pedir la lista; por ejemplo, porque la leyó una Revisión. */
  async function reload() {
    if (!isSignedIn) return;
    const current = Symbol();
    loading = current;
    if (state.failed && !state.ultimos) setState(nothing);
    let next: UltimosAgregadosState;
    try {
      const ultimos = await readJson(await request(ultimosAgregadosPath), ultimosSchema);
      next = { ultimos, failed: false };
    } catch (error) {
      console.error("No se pudieron cargar los Últimos agregados:", error);
      next = { ...state, failed: true };
    }
    if (loading !== current) return;
    loading = null;
    setState(next);
  }

  return {
    getState: () => state,
    reload,

    /**
     * Sigue a la sesión: carga la lista al entrar, y vuelve a probar si no se pudo. Mientras tanto
     * solo la cambia una Revisión, que avisa con `reload`: comprobar la sesión no la pide otra vez.
     */
    sessionChanged(session: SessionState) {
      isSignedIn = session.status === "signed-in";
      if (session.status === "signed-in") {
        const isPending = state.failed || (!state.ultimos && !loading);
        if (isPending && !session.offline) reload();
        return;
      }
      loading = null;
      if (state !== nothing) setState(nothing);
    },
  };
}
