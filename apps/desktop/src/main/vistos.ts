import {
  type FichaRef,
  fichaKey,
  fichaRef,
  hasFicha,
  type Seguimiento,
  type Visto,
  vistoPath,
  vistoQuitado,
  vistoRequest,
  visto as vistoSchema,
  vistosPath,
  vistos as vistosSchema,
} from "@rice-anime/shared";
import { noVistos, type VistosState } from "../shared/vistos.ts";
import { ApiError, json, readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface VistosOptions extends Pick<Session, "request"> {
  /** Se asegura de que la Ficha esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(ficha: FichaRef): Promise<void>;
  /** Se marcó uno en la API, que además lo dejó de seguir. */
  onSaved(visto: Visto): void;
  /** A uno se le quitó la marca en la API. `seguimiento`: con el que queda, o `null` si no se sigue. */
  onRemoved(seguimiento: Seguimiento | null): void;
  /** No se pudo guardar un cambio: puede que ya no haya conexión, o que sí se guardara. */
  onFailure(): void;
  onChange(state: VistosState): void;
}

/** Los Vistos de un Usuario. */
export function createVistos(options: VistosOptions) {
  const { request, ensureSaved, onSaved, onRemoved, onFailure, onChange } = options;
  const loader = createLoader({
    nothing: noVistos,
    name: "Vistos",
    read: async () => ({
      vistos: await readJson(await request(vistosPath), vistosSchema),
      failed: false,
    }),
    onChange,
  });

  /** Aplica a la lista un cambio que ya está en la API. */
  const applySaved = (change: (all: Visto[]) => Visto[]) => {
    const mustReload = loader.applySaved((state) =>
      state.vistos ? { ...state, vistos: change(state.vistos) } : state,
    );
    if (mustReload) loader.load();
  };
  const isOf = (visto: Visto) => (one: Visto) => visto.fichas.some((ficha) => hasFicha(one, ficha));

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
        const isSaved = isOf(saved);
        applySaved((all) => [saved, ...all.filter((one) => !isSaved(one))]);
        return true;
      } catch (error) {
        console.error(`No se pudo marcar como Visto ${fichaKey(ficha)}:`, error);
        onFailure();
        return false;
      }
    },

    /** Cambia solo la Calificación de uno que ya es Visto. Devuelve si se pudo guardar. */
    async rate(wanted: FichaRef, calificacion: number) {
      const ficha = fichaRef.parse(wanted);
      const body = vistoRequest.parse({ calificacion });
      try {
        const saved = await readJson(
          await request(vistoPath(ficha), json("PATCH", body)),
          vistoSchema,
        );
        const isSaved = isOf(saved);
        applySaved((all) => all.map((one) => (isSaved(one) ? saved : one)));
        return true;
      } catch (error) {
        console.error(`No se pudo cambiar la Calificación de ${fichaKey(ficha)}:`, error);
        // Otro Dispositivo lo quitó. Se sabe ya, antes de decir que falló.
        if (error instanceof ApiError && error.status === 404) {
          applySaved((all) => all.filter((one) => !hasFicha(one, ficha)));
        }
        onFailure();
        return false;
      }
    },

    /** Le quita la marca y la Calificación. Devuelve si se pudo guardar. */
    async remove(wanted: FichaRef) {
      const ficha = fichaRef.parse(wanted);
      try {
        const response = await request(vistoPath(ficha), { method: "DELETE" });
        const seguimiento = await readJson(response, vistoQuitado);
        applySaved((all) => all.filter((one) => !hasFicha(one, ficha)));
        onRemoved(seguimiento);
        return true;
      } catch (error) {
        console.error(`No se pudo quitar de Vistos ${fichaKey(ficha)}:`, error);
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
