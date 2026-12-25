import {
  type FichaRef,
  fichaKey,
  fichaRef,
  isSameFicha,
  type Seguimiento,
  type SeguimientoRequest,
  seguimientoPath,
  seguimiento as seguimientoSchema,
  seguimientosPath,
  seguimientos as seguimientosSchema,
} from "@rice-anime/shared";
import { noSeguimientos, type SeguimientosState } from "../shared/seguimientos.ts";
import { ApiError, json, readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface SeguimientosOptions extends Pick<Session, "request"> {
  /** Se asegura de que la Ficha esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(ficha: FichaRef): Promise<void>;
  /** Se guardó un cambio en la API. */
  onSaved(): void;
  /** No se pudo guardar un cambio: puede que ya no haya conexión, o que sí se guardara. */
  onFailure(): void;
  onChange(state: SeguimientosState): void;
}

/** Los Seguimientos de un Usuario. La lista y el detalle se pintan con este mismo estado. */
export function createSeguimientos(options: SeguimientosOptions) {
  const { request, ensureSaved, onSaved, onFailure, onChange } = options;
  const loader = createLoader({
    nothing: noSeguimientos,
    name: "Seguimientos",
    read: async () => ({
      seguimientos: await readJson(await request(seguimientosPath), seguimientosSchema),
      failed: false,
    }),
    onChange,
  });

  /** Guarda un cambio en la API y lo aplica a la lista. Devuelve si se pudo. */
  async function change(
    wanted: FichaRef,
    send: (ficha: FichaRef) => Promise<(others: Seguimiento[]) => Seguimiento[]>,
  ) {
    // Llega por IPC: el tipo no garantiza el valor.
    const ficha = fichaRef.parse(wanted);
    try {
      const apply = await send(ficha);
      onSaved();
      const wasLoading = loader.isLoading();
      loader.cancel();
      const state = loader.getState();
      const others = state.seguimientos?.filter((one) => !isSameFicha(one, ficha));
      if (others) loader.setState({ ...state, seguimientos: apply(others) });
      // Lo que se estaba cargando puede ser de antes del cambio.
      if (wasLoading || !others) loader.load();
      return true;
    } catch (error) {
      console.error(`No se pudo cambiar el Seguimiento de ${fichaKey(ficha)}:`, error);
      onFailure();
      return false;
    }
  }

  return {
    getState: loader.getState,

    /** Vuelve a pedir la lista; por ejemplo, porque cambió el Catálogo. */
    reload: loader.load,

    follow: (wanted: FichaRef, startEpisodio: number) =>
      change(wanted, async (ficha) => {
        await ensureSaved(ficha);
        const body: SeguimientoRequest = { startEpisodio };
        const response = await request(seguimientoPath(ficha), json("PUT", body));
        const saved = await readJson(response, seguimientoSchema);
        return (others) => [saved, ...others];
      }),

    unfollow: (wanted: FichaRef) =>
      change(wanted, async (ficha) => {
        const response = await request(seguimientoPath(ficha), { method: "DELETE" });
        if (!response.ok) throw new ApiError(response.status);
        return (others) => others;
      }),

    /**
     * Cada vez que la sesión se comprueba con la API, se pone al día con lo que se haya hecho en
     * otros Dispositivos. Sin conexión conserva lo último cargado.
     */
    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}
