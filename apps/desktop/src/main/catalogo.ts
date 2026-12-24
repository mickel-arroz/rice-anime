import {
  type Anime,
  type AnimeUpload,
  animePath,
  anime as animeSchema,
  maxEpisodiosPerUpload,
} from "@rice-anime/shared";
import { ApiError, json, readJson } from "./api-client.ts";
import type { Session } from "./session.ts";

export type Catalogo = ReturnType<typeof createCatalogo>;

/** El Catálogo compartido, que guarda la API. Todo falla si la API no responde. */
export function createCatalogo({ request }: Pick<Session, "request">) {
  return {
    /** Un Anime guardado, con sus Episodios. `null` es que nadie lo ha leído todavía. */
    async getAnime(slug: string): Promise<Anime | null> {
      const response = await request(animePath(slug));
      return response.status === 404 ? null : readJson(response, animeSchema);
    },

    /** Guarda lo leído de un Anime. */
    saveAnime: (slug: string, leido: AnimeUpload) => uploadAnime(request, animePath(slug), leido),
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
