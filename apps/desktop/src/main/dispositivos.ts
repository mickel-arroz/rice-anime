import {
  type DispositivoRename,
  type DispositivoVinculado,
  dispositivoId,
  dispositivoPath,
  dispositivosPath,
  dispositivosVinculados,
  dispositivoVinculado,
} from "@rice-anime/shared";
import { type DispositivosState, noDispositivos } from "../shared/dispositivos.ts";
import { ApiError, json, readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface DispositivosOptions extends Pick<Session, "request"> {
  /**
   * Vuelve a comprobar la sesión: también lleva el nombre de este Dispositivo y, si un cambio falló,
   * dice si se perdió la conexión.
   */
  checkSession(): void;
  onChange(state: DispositivosState): void;
}

/** Los Dispositivos de un Usuario. Cada Sincronización los pide a la API. */
export function createDispositivos({ request, checkSession, onChange }: DispositivosOptions) {
  const loader = createLoader<DispositivosState>({
    nothing: noDispositivos,
    name: "Dispositivos",
    read: async () => ({
      dispositivos: await readJson(await request(dispositivosPath), dispositivosVinculados),
      syncedAt: new Date().toISOString(),
      failed: false,
    }),
    onChange,
  });

  /** Aplica a la lista un cambio que ya está en la API. */
  function apply(change: (dispositivos: DispositivoVinculado[]) => DispositivoVinculado[]) {
    const wasLoading = loader.isLoading();
    loader.cancel();
    const state = loader.getState();
    if (state.dispositivos) {
      loader.setState({ ...state, dispositivos: change(state.dispositivos) });
    }
    // Lo que se estaba cargando puede ser de antes del cambio.
    if (wasLoading) loader.load();
  }

  return {
    getState: loader.getState,

    /** Espera a que termine la Sincronización en curso, si la hay. */
    synced: loader.loaded,

    /** Le cambia el nombre a un Dispositivo del Usuario. Devuelve si se pudo guardar. */
    async rename(id: string, name: string) {
      // Llega por IPC: el tipo no garantiza el valor.
      const path = dispositivoPath(dispositivoId.parse(id));
      const body: DispositivoRename = { name };
      try {
        const renamed = await readJson(
          await request(path, json("PATCH", body)),
          dispositivoVinculado,
        );
        apply((all) => all.map((one) => (one.id === renamed.id ? renamed : one)));
        if (renamed.current) checkSession();
        return true;
      } catch (error) {
        console.error(`No se pudo renombrar el Dispositivo ${id}:`, error);
        checkSession();
        return false;
      }
    },

    /** Desvincula otro Dispositivo del Usuario. Devuelve si se pudo. */
    async unlink(id: string) {
      // Llega por IPC: el tipo no garantiza el valor.
      const path = dispositivoPath(dispositivoId.parse(id));
      try {
        const response = await request(path, { method: "DELETE" });
        if (!response.ok) throw new ApiError(response.status);
        apply((all) => all.filter((one) => one.id !== id));
        return true;
      } catch (error) {
        console.error(`No se pudo desvincular el Dispositivo ${id}:`, error);
        checkSession();
        return false;
      }
    },

    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}
