import { type FichaRef, fichaRef, type SitioId, sitioId } from "@rice-anime/shared";
import type { AnimeEncontrado, AnimeVisto, Pedido, SitioReading } from "../shared/sitios.ts";
import { hasChanges, merge, onlyNew, visto } from "./anime-detail.ts";
import type { Catalogo } from "./catalogo.ts";
import type { Sitios } from "./sitios/sitios.ts";

interface CandidatasOptions {
  sitios: Pick<Sitios, "readBusqueda" | "readAnime">;
  catalogo: Pick<Catalogo, "getFicha" | "saveFicha">;
}

/**
 * Las Fichas entre las que el Usuario elige cuál es un Anime en un Sitio. Se busca o se lee una sola cosa a
 * la vez: lo nuevo cancela lo anterior. Como lo pide él, un Sitio puede pedirle la verificación.
 */
export function createCandidatas({ sitios, catalogo }: CandidatasOptions) {
  let current = new AbortController();
  const next = () => {
    current.abort();
    current = new AbortController();
    return current.signal;
  };

  return {
    async search(
      sitio: SitioId,
      text: string,
      { isRetry }: Pedido = {},
    ): Promise<SitioReading<AnimeEncontrado[]>> {
      // Llega por IPC: el tipo no garantiza el valor.
      const id = sitioId.parse(sitio);
      return sitios.readBusqueda(id, String(text), { signal: next(), isRetry });
    },

    /** Lee una entera y la deja en el Catálogo, para poder elegirla. `null` es que su Sitio no la tiene. */
    async read(
      wanted: FichaRef,
      { isRetry }: Pedido = {},
    ): Promise<SitioReading<AnimeVisto | null>> {
      const ficha = fichaRef.parse(wanted);
      const signal = next();
      const saved = await catalogo.getFicha(ficha).catch(() => null);
      if (signal.aborted) return { status: "cancelled" };
      const known = saved?.listed ?? null;
      const reading = await sitios.readAnime(ficha, { known, signal, isRetry });
      if (reading.status !== "read") {
        // Con la lista de antes basta para saber si es la que busca.
        const canUseSaved = reading.status !== "cancelled" && saved?.listed;
        return canUseSaved ? { status: "read", value: visto(saved) } : reading;
      }
      if (!reading.value) return { status: "read", value: null };
      const nuevo = onlyNew(saved, reading.value.ficha);
      if (hasChanges(saved, nuevo)) await catalogo.saveFicha(ficha, nuevo);
      return { status: "read", value: merge(saved, nuevo) };
    },

    cancel: () => current.abort(),
  };
}
