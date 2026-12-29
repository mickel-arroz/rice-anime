import {
  type FichaRef,
  fichaKey,
  fichaRef,
  hasFicha,
  indiceDeVistos,
  type Seguimiento,
  type TandaDeVistosQuery,
  tandaDeVistos,
  tandaDeVistosPath,
  type VistoEnIndice,
  vistoGuardado,
  vistoPath,
  vistoQuitado,
  vistoRequest,
  vistosEtag,
  vistosPath,
} from "@rice-anime/shared";
import { noVistos, type TandaLeida, type VistosState } from "../shared/vistos.ts";
import { ApiError, json, readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface VistosOptions extends Pick<Session, "request"> {
  /** Se asegura de que la Ficha esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(ficha: FichaRef): Promise<void>;
  /** Se marcó uno en la API, que además lo dejó de seguir. */
  onSaved(visto: VistoEnIndice): void;
  /** A uno se le quitó la marca en la API. `seguimiento`: con el que queda, o `null` si no se sigue. */
  onRemoved(seguimiento: Seguimiento | null): void;
  /** No se pudo guardar un cambio: puede que ya no haya conexión, o que sí se guardara. */
  onFailure(): void;
  onChange(state: VistosState): void;
}

/** Los Vistos de un Usuario. */
export function createVistos(options: VistosOptions) {
  const { request, ensureSaved, onSaved, onRemoved, onFailure, onChange } = options;
  const loader = createLoader<VistosState>({
    nothing: noVistos,
    name: "Vistos",
    async read(): Promise<VistosState> {
      const known: VistosState = loader.getState();
      const headers = known.vistos ? { "if-none-match": vistosEtag(known.version) } : {};
      const response = await request(vistosPath, { headers });
      // Nada cambió desde la última vez, que es lo normal.
      if (known.vistos && response.status === 304) return known;
      return { ...(await readJson(response, indiceDeVistos)), failed: false };
    },
    onChange,
  });

  /** Aplica un cambio que ya está en la API, que quedó en esa versión; `null` si no la dijo. */
  const applySaved = (
    version: number | null,
    change: (all: VistoEnIndice[]) => VistoEnIndice[],
  ) => {
    const before = loader.getState();
    // Si se saltó alguna, otro Dispositivo cambió algo más: con la que se tenía, la próxima carga lo trae.
    const isNext = version === before.version + 1;
    const mustReload = loader.applySaved((state) =>
      state.vistos
        ? { ...state, vistos: change(state.vistos), version: isNext ? version : state.version }
        : state,
    );
    if (mustReload || (version !== null && !isNext)) loader.load();
  };
  const isOf = (visto: VistoEnIndice) => (one: VistoEnIndice) =>
    visto.fichas.some((ficha) => hasFicha(one, ficha));

  return {
    getState: loader.getState,

    /** Vuelve a pedir la lista; por ejemplo, porque un Anime tiene otras Fichas. */
    reload: loader.load,

    /** Espera a la carga en curso, si la hay. */
    loaded: loader.loaded,

    /** Unos cuantos de la lista, con lo que enseña su card. */
    async tanda(query: TandaDeVistosQuery): Promise<TandaLeida> {
      try {
        const response = await request(tandaDeVistosPath(query));
        if (response.status === 409) return { status: "changed" };
        const tanda = await readJson(response, tandaDeVistos);
        // Otro Dispositivo cambió algo, y aquí todavía no se sabía.
        if (tanda.version > loader.getState().version) loader.load();
        return { status: "read", tanda };
      } catch (error) {
        console.error("No se pudieron cargar más Vistos:", error);
        return { status: "failed" };
      }
    },

    /** Marca un Anime con esa Calificación. Devuelve si se pudo guardar. */
    async mark(wanted: FichaRef, calificacion: number) {
      // Llega por IPC: el tipo no garantiza el valor.
      const ficha = fichaRef.parse(wanted);
      const body = vistoRequest.parse({ calificacion });
      try {
        await ensureSaved(ficha);
        const { version, visto: saved } = await readJson(
          await request(vistoPath(ficha), json("PUT", body)),
          vistoGuardado,
        );
        onSaved(saved);
        const isSaved = isOf(saved);
        applySaved(version, (all) => [saved, ...all.filter((one) => !isSaved(one))]);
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
        const { version, visto: saved } = await readJson(
          await request(vistoPath(ficha), json("PATCH", body)),
          vistoGuardado,
        );
        const isSaved = isOf(saved);
        applySaved(version, (all) => all.map((one) => (isSaved(one) ? saved : one)));
        return true;
      } catch (error) {
        console.error(`No se pudo cambiar la Calificación de ${fichaKey(ficha)}:`, error);
        // Otro Dispositivo lo quitó. Se sabe ya, antes de decir que falló.
        if (error instanceof ApiError && error.status === 404) {
          applySaved(null, (all) => all.filter((one) => !hasFicha(one, ficha)));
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
        const { version, seguimiento } = await readJson(response, vistoQuitado);
        applySaved(version, (all) => all.filter((one) => !hasFicha(one, ficha)));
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
