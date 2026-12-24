import {
  type Anime,
  type AnimeUpload,
  animePath,
  anime as animeSchema,
  maxEpisodiosPerUpload,
} from "@rice-anime/shared";
import { json, readJson } from "./api-client.ts";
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

    /**
     * Guarda lo leído de un Anime. Los Episodios van por partes y de menor a mayor: si una falla,
     * lo guardado es el principio de la lista y la siguiente lectura sigue desde ahí.
     */
    async saveAnime(slug: string, { episodios, ...metadata }: AnimeUpload) {
      let start = 0;
      do {
        const part = episodios.slice(start, start + maxEpisodiosPerUpload);
        const body: AnimeUpload = { ...metadata, episodios: part };
        const response = await request(animePath(slug), json("PUT", body));
        if (!response.ok) throw new Error(`La API respondió ${response.status}`);
        start += part.length;
      } while (start < episodios.length);
    },
  };
}
