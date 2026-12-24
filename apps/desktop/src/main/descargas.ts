import { cola as colaSchema, descargasPath } from "@rice-anime/shared";
import { type DescargasState, noDescargas } from "../shared/descargas.ts";
import { readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface DescargasOptions extends Pick<Session, "request"> {
  onChange(state: DescargasState): void;
}

/**
 * Las Descargas que le tocan a esta PC. Cada Sincronización las pide a la API: al abrir la app, cada
 * vez que se comprueba la sesión y con "Actualizar". Nunca consulta jkanime.
 */
export function createDescargas({ request, onChange }: DescargasOptions) {
  let isDownloading = false;
  const loader = createLoader({
    nothing: noDescargas,
    name: "Episodios que tocan",
    read: async () => ({
      cola: await readJson(await request(descargasPath), colaSchema),
      syncedAt: new Date().toISOString(),
      failed: false,
    }),
    onChange,
  });

  return {
    getState: loader.getState,

    /** Vuelve a pedir lo que toca; por ejemplo, porque cambió un Seguimiento o el Catálogo. */
    reload: async () => {
      if (isDownloading) await loader.load();
    },

    /** Espera a que termine la Sincronización en curso, si la hay. */
    synced: loader.loaded,

    sessionChecked({ dispositivo, offline }: Pick<SignedInSession, "dispositivo" | "offline">) {
      isDownloading = dispositivo.downloadsSince !== null;
      if (!isDownloading) return loader.reset();
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}
