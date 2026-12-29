import {
  type FichaRef,
  fichaKey,
  fichaRef,
  hasFicha,
  type Visto,
  vistoPath,
  vistoRequest,
  visto as vistoSchema,
  vistosPath,
  vistos as vistosSchema,
} from "@rice-anime/shared";
import { noVistos, type VistosState } from "../shared/vistos.ts";
import { json, readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface VistosOptions extends Pick<Session, "request"> {
  /** Se asegura de que la Ficha esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(ficha: FichaRef): Promise<void>;
  /** Se marcó uno en la API, que además lo dejó de seguir. */
  onSaved(visto: Visto): void;
  /** No se pudo guardar un cambio: puede que ya no haya conexión, o que sí se guardara. */
  onFailure(): void;
  onChange(state: VistosState): void;
}

/** Los Vistos de un Usuario. */
export function createVistos(options: VistosOptions) {
  const { request, ensureSaved, onSaved, onFailure, onChange } = options;
  const loader = createLoader({
    nothing: noVistos,
    name: "Vistos",
    read: async () => ({
      vistos: await readJson(await request(vistosPath), vistosSchema),
      failed: false,
    }),
    onChange,
  });

  return {
    getState: loader.getState,

    /** Vuelve a pedir la lista; por ejemplo, porque un Anime tiene otras Fichas. */
    reload: loader.load,

    /** Espera a la carga en curso, si la hay. */
    loaded: loader.loaded,

    /** Marca un Anime con esa Calificación. Devuelve si se pudo guardar. */
    async mark(wanted: FichaRef, calificacion: number) {
      // Llega por IPC: el tipo no garantiza el valor.
      const ficha = fichaRef.parse(wanted);
      const body = vistoRequest.parse({ calificacion });
      try {
        await ensureSaved(ficha);
        const saved = await readJson(
          await request(vistoPath(ficha), json("PUT", body)),
          vistoSchema,
        );
        onSaved(saved);
        const mustReload = loader.applySaved((state) => {
          const others = state.vistos?.filter(
            (one) => !saved.fichas.some((ficha) => hasFicha(one, ficha)),
          );
          return others ? { ...state, vistos: [saved, ...others] } : state;
        });
        if (mustReload) loader.load();
        return true;
      } catch (error) {
        console.error(`No se pudo marcar como Visto ${fichaKey(ficha)}:`, error);
        onFailure();
        return false;
      }
    },

    /** Cada vez que la sesión se comprueba con la API, se pone al día. Sin conexión conserva lo último cargado. */
    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}
