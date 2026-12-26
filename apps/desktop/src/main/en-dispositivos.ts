import {
  type AnimeEnDispositivo,
  animeEnDispositivos,
  animeEnDispositivosPath,
  animeSlug,
} from "@rice-anime/shared";
import { readJson } from "./api-client.ts";
import type { Session } from "./session.ts";

/** Qué pasó con cada Episodio de un Anime en los Dispositivos de un Usuario. */
export function createEnDispositivos({ request }: Pick<Session, "request">) {
  /** Lo último que se supo de cada Anime, para cuando no haya conexión. */
  const known = new Map<string, AnimeEnDispositivo[]>();

  return {
    /** Lo pide a la API. Si no responde, da lo último que se supo, o `null` si nada. */
    async get(slug: string): Promise<AnimeEnDispositivo[] | null> {
      // Llega por IPC: el tipo no garantiza el valor.
      const path = animeEnDispositivosPath(animeSlug.parse(slug));
      try {
        known.set(slug, await readJson(await request(path), animeEnDispositivos));
      } catch (error) {
        console.error(`No se pudo saber dónde se descargó ${slug}:`, error);
      }
      return known.get(slug) ?? null;
    },
  };
}
