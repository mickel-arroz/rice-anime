import {
  type FichaRef,
  fichaKey,
  fichaRef,
  hasFicha,
  hasSomeFicha,
  indiceDeVistos,
  type Seguimiento,
  type TandaDeVistosQuery,
  tandaDeVistos,
  tandaDeVistosPath,
  type VistoEnIndice,
  type VistoGuardado,
  vistoGuardado,
  vistoPath,
  vistoQuitado,
  vistoRequest,
  vistosEtag,
  vistosPath,
  vistoTerminadoPath,
} from "@rice-anime/shared";
import { noVistos, type TandaLeida, type VistosState } from "../shared/vistos.ts";
import { json, readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface VistosOptions extends Pick<Session, "request"> {
  /** Se asegura de que la Ficha esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(ficha: FichaRef): Promise<void>;
  /** Se marcó uno en la API, o se terminó otra vez, y además se dejó de seguir. */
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
  /** Quedó así, y pasa a recién marcado. */
  const putFirst = ({ version, visto: saved }: VistoGuardado) =>
    applySaved(version, (all) => [saved, ...all.filter((one) => !hasSomeFicha(one, saved.fichas))]);
  const without = (ficha: FichaRef) => (all: VistoEnIndice[]) =>
    all.filter((one) => !hasFicha(one, ficha));

  /** Guarda un cambio en la API y lo aplica a la lista. Devuelve si se pudo. */
  async function change(
    wanted: FichaRef,
    /** Lo que no se pudo, para el registro de errores. */
    name: string,
    send: (ficha: FichaRef) => Promise<void>,
  ) {
    // Llega por IPC: el tipo no garantiza el valor.
    const ficha = fichaRef.parse(wanted);
    try {
      await send(ficha);
      return true;
    } catch (error) {
      console.error(`No se pudo ${name} ${fichaKey(ficha)}:`, error);
      onFailure();
      return false;
    }
  }

  /** Cambia algo de uno que ya es Visto. */
  async function sendToVisto(ficha: FichaRef, path: string, init: RequestInit) {
    const response = await request(path, init);
    // Otro Dispositivo lo quitó. Se sabe ya, antes de decir que falló.
    if (response.status === 404) applySaved(null, without(ficha));
    return readJson(response, vistoGuardado);
  }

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
        // Otro Dispositivo cambió algo, o son otros los Sitios que se usan, y aquí todavía no se sabía.
        if (tanda.version !== loader.getState().version) loader.load();
        return { status: "read", tanda };
      } catch (error) {
        console.error("No se pudieron cargar más Vistos:", error);
        return { status: "failed" };
      }
    },

    /** Marca un Anime con esa Calificación. Devuelve si se pudo guardar. */
    async mark(wanted: FichaRef, calificacion: number) {
      const body = vistoRequest.parse({ calificacion });
      return change(wanted, "marcar como Visto", async (ficha) => {
        await ensureSaved(ficha);
        const response = await request(vistoPath(ficha), json("PUT", body));
        const saved = await readJson(response, vistoGuardado);
        putFirst(saved);
        onSaved(saved.visto);
      });
    },

    /** Cambia solo la Calificación de uno que ya es Visto. Devuelve si se pudo guardar. */
    async rate(wanted: FichaRef, calificacion: number) {
      const body = vistoRequest.parse({ calificacion });
      return change(wanted, "cambiar la Calificación de", async (ficha) => {
        const init = json("PATCH", body);
        const { version, visto: saved } = await sendToVisto(ficha, vistoPath(ficha), init);
        applySaved(version, (all) =>
          all.map((one) => (hasSomeFicha(one, saved.fichas) ? saved : one)),
        );
      });
    },

    /** "Ya lo terminé": deja de seguir uno que ya es Visto, con la Calificación que tenga en la API. */
    finish: (wanted: FichaRef) =>
      change(wanted, "terminar", async (ficha) => {
        const saved = await sendToVisto(ficha, vistoTerminadoPath(ficha), { method: "POST" });
        putFirst(saved);
        onSaved(saved.visto);
      }),

    /** Le quita la marca y la Calificación. Devuelve si se pudo guardar. */
    remove: (wanted: FichaRef) =>
      change(wanted, "quitar de Vistos", async (ficha) => {
        const response = await request(vistoPath(ficha), { method: "DELETE" });
        const { version, seguimiento } = await readJson(response, vistoQuitado);
        applySaved(version, without(ficha));
        onRemoved(seguimiento);
      }),

    /** Cada vez que la sesión se comprueba con la API, se pone al día. Sin conexión conserva lo último cargado. */
    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      if (!offline) loader.load();
    },

    dispose: loader.dispose,
  };
}
