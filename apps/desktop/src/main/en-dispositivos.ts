import {
  type AnimeEnDispositivo,
  animeEnDispositivos,
  animeEnDispositivosPath,
  type FichaRef,
  fichaKey,
  fichaRef,
} from "@rice-anime/shared";
import { readJson } from "./api-client.ts";
import type { Session } from "./session.ts";

/** Qué pasó con cada Episodio de un Anime en los Dispositivos de un Usuario. */
export function createEnDispositivos({ request }: Pick<Session, "request">) {
  /** Lo último que se supo de cada Ficha, para cuando no haya conexión. */
  const known = new Map<string, AnimeEnDispositivo[]>();

  return {
    /** Lo pide a la API. Si no responde, da lo último que se supo, o `null` si nada. */
    async get(wanted: FichaRef): Promise<AnimeEnDispositivo[] | null> {
      // Llega por IPC: el tipo no garantiza el valor.
      const ficha = fichaRef.parse(wanted);
      const key = fichaKey(ficha);
      try {
        const response = await request(animeEnDispositivosPath(ficha));
        known.set(key, await readJson(response, animeEnDispositivos));
      } catch (error) {
        console.error(`No se pudo saber dónde se descargó ${key}:`, error);
      }
      return known.get(key) ?? null;
    },
  };
}
