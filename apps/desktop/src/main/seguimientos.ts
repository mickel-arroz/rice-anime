import {
  animeSlug,
  type Seguimiento,
  type SeguimientoRequest,
  seguimientoPath,
  seguimiento as seguimientoSchema,
  seguimientosPath,
  seguimientos as seguimientosSchema,
} from "@rice-anime/shared";
import type { SessionState } from "../shared/ipc.ts";
import type { SeguimientosState } from "../shared/seguimientos.ts";
import { ApiError, json, readJson } from "./api-client.ts";
import { createLoader } from "./loader.ts";
import type { Session } from "./session.ts";

interface SeguimientosOptions extends Pick<Session, "request"> {
  /** Se asegura de que el Anime esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(slug: string): Promise<void>;
  /** No se pudo guardar un cambio: puede que ya no haya conexión, o que sí se guardara. */
  onFailure(): void;
  onChange(state: SeguimientosState): void;
}

const nothing: SeguimientosState = { seguimientos: null, failed: false };

/** Los Seguimientos del Usuario con sesión. La lista y el detalle se pintan con este mismo estado. */
export function createSeguimientos(options: SeguimientosOptions) {
  const { request, ensureSaved, onFailure, onChange } = options;
  /** El Usuario al que pertenece la lista. */
  let owner: string | null = null;
  const loader = createLoader({
    nothing,
    name: "Seguimientos",
    read: async () => ({
      seguimientos: await readJson(await request(seguimientosPath), seguimientosSchema),
      failed: false,
    }),
    onChange,
  });

  /** Guarda un cambio en la API y lo aplica a la lista. Devuelve si se pudo. */
  async function change(
    slug: string,
    send: () => Promise<(others: Seguimiento[]) => Seguimiento[]>,
  ) {
    // Llega por IPC: el tipo no garantiza el valor.
    animeSlug.parse(slug);
    const usuario = owner;
    try {
      const apply = await send();
      if (owner !== usuario) return true;
      const wasLoading = loader.isLoading();
      loader.cancel();
      const state = loader.getState();
      const others = state.seguimientos?.filter((one) => one.slug !== slug);
      if (others) loader.setState({ ...state, seguimientos: apply(others) });
      // Lo que se estaba cargando puede ser de antes del cambio.
      if (wasLoading || !others) loader.load();
      return true;
    } catch (error) {
      console.error(`No se pudo cambiar el Seguimiento de ${slug}:`, error);
      onFailure();
      return false;
    }
  }

  return {
    getState: loader.getState,

    /** Vuelve a pedir la lista; por ejemplo, porque cambió el Catálogo. */
    reload: async () => {
      if (owner !== null) await loader.load();
    },

    follow: (slug: string, startEpisodio: number) =>
      change(slug, async () => {
        await ensureSaved(slug);
        const body: SeguimientoRequest = { startEpisodio };
        const response = await request(seguimientoPath(slug), json("PUT", body));
        const saved = await readJson(response, seguimientoSchema);
        return (others) => [saved, ...others];
      }),

    unfollow: (slug: string) =>
      change(slug, async () => {
        const response = await request(seguimientoPath(slug), { method: "DELETE" });
        if (!response.ok) throw new ApiError(response.status);
        return (others) => others;
      }),

    /**
     * Sigue a la sesión: cada vez que se comprueba con la API, se pone al día con lo que se haya
     * hecho en otros Dispositivos. Sin conexión conserva lo último cargado.
     */
    sessionChanged(session: SessionState) {
      const usuario = session.status === "signed-in" ? session.usuario.id : null;
      if (usuario !== owner) {
        owner = usuario;
        loader.reset();
      }
      if (session.status === "signed-in" && !session.offline) loader.load();
    },
  };
}
