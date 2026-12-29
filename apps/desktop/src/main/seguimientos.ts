import {
  type FichaRef,
  fichaKey,
  fichaRef,
  hasFicha,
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
  /** Se guardó un cambio en la API. `empezado`: el que no seguía y empezó a seguir, si fue eso. */
  onSaved(empezado: Seguimiento | null): void;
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
    /** Devuelve cómo quedó, o `null` si ya no lo sigue. */
    send: (ficha: FichaRef) => Promise<Seguimiento | null>,
  ) {
    // Llega por IPC: el tipo no garantiza el valor.
    const ficha = fichaRef.parse(wanted);
    // Cambiar el Episodio de inicio es la misma petición.
    const isKnown = loader.getState().seguimientos?.some((one) => hasFicha(one, ficha)) ?? false;
    try {
      const saved = await send(ficha);
      onSaved(isKnown ? null : saved);
      // Vale para todo el Anime, y la respuesta puede traer Fichas suyas que aquí no se conocían.
      const changed = [ficha, ...(saved?.fichas ?? [])];
      const mustReload = loader.applySaved((state) => {
        const others = state.seguimientos?.filter(
          (one) => !changed.some((ficha) => hasFicha(one, ficha)),
        );
        return others ? { ...state, seguimientos: saved ? [saved, ...others] : others } : state;
      });
      if (mustReload) loader.load();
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

    /** Espera a la carga en curso, si la hay. */
    loaded: loader.loaded,

    follow: (wanted: FichaRef, startEpisodio: number) =>
      change(wanted, async (ficha) => {
        await ensureSaved(ficha);
        const body: SeguimientoRequest = { startEpisodio };
        const response = await request(seguimientoPath(ficha), json("PUT", body));
        return readJson(response, seguimientoSchema);
      }),

    unfollow: (wanted: FichaRef) =>
      change(wanted, async (ficha) => {
        const response = await request(seguimientoPath(ficha), { method: "DELETE" });
        if (!response.ok) throw new ApiError(response.status);
        return null;
      }),

    /** La API lo volvió a seguir por otro cambio, como estaba. Si ya se seguía, no hace nada. */
    restored(seguimiento: Seguimiento) {
      const { fichas, createdAt } = seguimiento;
      const isSame = (one: Seguimiento) => fichas.some((ficha) => hasFicha(one, ficha));
      if (loader.getState().seguimientos?.some(isSame)) return;
      onSaved(seguimiento);
      const mustReload = loader.applySaved((state) => {
        if (!state.seguimientos) return state;
        // Van del más reciente al más antiguo.
        const older = state.seguimientos.findIndex((one) => one.createdAt < createdAt);
        const index = older === -1 ? state.seguimientos.length : older;
        return { ...state, seguimientos: state.seguimientos.toSpliced(index, 0, seguimiento) };
      });
      if (mustReload) loader.load();
    },

    /** La API lo dejó de seguir por otro cambio. */
    removed({ fichas }: Pick<Seguimiento, "fichas">) {
      const mustReload = loader.applySaved((state) => {
        const isRemoved = (one: Seguimiento) => fichas.some((ficha) => hasFicha(one, ficha));
        if (!state.seguimientos) return state;
        return { ...state, seguimientos: state.seguimientos.filter((one) => !isRemoved(one)) };
      });
      if (mustReload) loader.load();
    },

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
