import {
  type Anime,
  type AnimeUpload,
  animePath,
  anime as animeSchema,
  maxEpisodiosPerUpload,
} from "@rice-anime/shared";
import { ApiError, json, readJson } from "./api-client.ts";
import type { Session } from "./session.ts";

interface CatalogoOptions extends Pick<Session, "request"> {
  /** El Catálogo ya tiene Episodios de ese Anime que antes no tenía. */
  onEpisodiosSaved(slug: string): void;
}

export type Catalogo = ReturnType<typeof createCatalogo>;

/** El Catálogo compartido, que guarda la API. Lo que no se pudo subir queda pendiente aquí. */
export function createCatalogo({ request, onEpisodiosSaved }: CatalogoOptions) {
  /** Las subidas en curso, por slug. */
  const uploads = new Map<string, Promise<void>>();
  /** Lo leído que no se pudo subir, por slug. */
  const unsaved = new Map<string, AnimeUpload>();

  /** Sube lo leído de un Anime. No falla: si no se pudo, queda pendiente para `ensureSaved`. */
  async function saveAnime(slug: string, leido: AnimeUpload) {
    const upload = uploadAnime(request, animePath(slug), leido).then(
      () => {
        unsaved.delete(slug);
        if (leido.episodios.length > 0) onEpisodiosSaved(slug);
      },
      (error: unknown) => {
        unsaved.set(slug, leido);
        console.error(`No se pudo guardar ${slug} en el Catálogo:`, error);
      },
    );
    uploads.set(slug, upload);
    await upload;
    if (uploads.get(slug) === upload) uploads.delete(slug);
  }

  return {
    /**
     * Un Anime guardado, con sus Episodios. `null` es que nadie lo ha leído todavía. Falla si la API
     * no responde.
     */
    async getAnime(slug: string): Promise<Anime | null> {
      // Una subida a medias parecería una lista más corta.
      await uploads.get(slug);
      const response = await request(animePath(slug));
      return response.status === 404 ? null : readJson(response, animeSchema);
    },

    saveAnime,

    /**
     * Espera a que lo leído de ese Anime esté en el Catálogo, y vuelve a subirlo si había fallado.
     * Rechaza si no se pudo.
     */
    async ensureSaved(slug: string) {
      await uploads.get(slug);
      const pending = unsaved.get(slug);
      if (pending) await saveAnime(slug, pending);
      if (unsaved.has(slug)) throw new Error(`${slug} no está en el Catálogo`);
    },
  };
}

/**
 * Sube lo leído de un Anime. Los Episodios van por partes, y solo la última dice hasta dónde llega
 * la lista de jkanime: si una falla, la siguiente lectura no da por guardado lo que falta.
 */
export async function uploadAnime(
  request: Session["request"],
  path: string,
  { episodios, listed, ...metadata }: AnimeUpload,
) {
  let start = 0;
  do {
    const part = episodios.slice(start, start + maxEpisodiosPerUpload);
    start += part.length;
    const isLast = start >= episodios.length;
    const body: AnimeUpload = { ...metadata, episodios: part, ...(isLast && listed && { listed }) };
    const response = await request(path, json("PUT", body));
    if (!response.ok) throw new ApiError(response.status);
  } while (start < episodios.length);
}
