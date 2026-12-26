import {
  type Ficha,
  type FichaRef,
  type FichaUpload,
  fichaKey,
  fichaPath,
  ficha as fichaSchema,
  maxEpisodiosPerUpload,
} from "@rice-anime/shared";
import { ApiError, json, readJson } from "./api-client.ts";
import type { Session } from "./session.ts";

interface CatalogoOptions extends Pick<Session, "request"> {
  /** El Catálogo ya tiene Episodios de esa Ficha que antes no tenía. */
  onEpisodiosSaved(ficha: FichaRef): void;
}

export type Catalogo = ReturnType<typeof createCatalogo>;

/** El Catálogo compartido, que guarda la API. Lo que no se pudo subir queda pendiente aquí. */
export function createCatalogo({ request, onEpisodiosSaved }: CatalogoOptions) {
  /** Las subidas en curso, por Ficha. */
  const uploads = new Map<string, Promise<void>>();
  /** Lo leído que no se pudo subir, por Ficha. */
  const unsaved = new Map<string, FichaUpload>();

  /** Sube lo leído de una Ficha. No falla: si no se pudo, queda pendiente para `ensureSaved`. */
  async function saveFicha(ficha: FichaRef, leido: FichaUpload) {
    const key = fichaKey(ficha);
    const upload = uploadFicha(request, fichaPath(ficha), leido).then(
      () => {
        unsaved.delete(key);
        if (leido.episodios.length > 0) onEpisodiosSaved(ficha);
      },
      (error: unknown) => {
        unsaved.set(key, leido);
        console.error(`No se pudo guardar ${key} en el Catálogo:`, error);
      },
    );
    uploads.set(key, upload);
    await upload;
    if (uploads.get(key) === upload) uploads.delete(key);
  }

  return {
    /**
     * Una Ficha guardada, con sus Episodios. `null` es que nadie la ha leído todavía. Falla si la API
     * no responde.
     */
    async getFicha(ficha: FichaRef): Promise<Ficha | null> {
      // Una subida a medias parecería una lista más corta.
      await uploads.get(fichaKey(ficha));
      const response = await request(fichaPath(ficha));
      return response.status === 404 ? null : readJson(response, fichaSchema);
    },

    saveFicha,

    /**
     * Espera a que lo leído de esa Ficha esté en el Catálogo, y vuelve a subirlo si había fallado.
     * Rechaza si no se pudo.
     */
    async ensureSaved(ficha: FichaRef) {
      const key = fichaKey(ficha);
      await uploads.get(key);
      const pending = unsaved.get(key);
      if (pending) await saveFicha(ficha, pending);
      if (unsaved.has(key)) throw new Error(`${key} no está en el Catálogo`);
    },
  };
}

/**
 * Sube lo leído de una Ficha. Los Episodios van por partes, y solo la última dice hasta dónde llega
 * la lista de su Sitio: si una falla, la siguiente lectura no da por guardado lo que falta.
 */
export async function uploadFicha(
  request: Session["request"],
  path: string,
  { episodios, listed, ...metadata }: FichaUpload,
) {
  let start = 0;
  do {
    const part = episodios.slice(start, start + maxEpisodiosPerUpload);
    start += part.length;
    const isLast = start >= episodios.length;
    const body: FichaUpload = { ...metadata, episodios: part, ...(isLast && listed && { listed }) };
    const response = await request(path, json("PUT", body));
    if (!response.ok) throw new ApiError(response.status);
  } while (start < episodios.length);
}
