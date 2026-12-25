import { maxSearchLength } from "@rice-anime/shared";
import type { AnimeEncontrado, JkanimeReading } from "../../shared/jkanime.ts";
import type { JkanimeBrowser } from "./browser.ts";
import { readSearch } from "./reader.ts";

interface AnimeSearchOptions {
  browser: Pick<JkanimeBrowser, "read">;
  siteUrl: string;
}

/** La búsqueda de Animes por nombre. Hay una sola a la vez: la nueva cancela la anterior. */
export function createAnimeSearch({ browser, siteUrl }: AnimeSearchOptions) {
  let current = new AbortController();
  const cancel = () => current.abort();

  return {
    async search(text: string): Promise<JkanimeReading<AnimeEncontrado[]>> {
      // Llega por IPC: el tipo no garantiza el valor.
      if (typeof text !== "string") throw new TypeError("La búsqueda no es un texto");
      cancel();
      const path = searchPath(text);
      if (!path) return { status: "read", value: [] };
      current = new AbortController();
      return browser.read(new URL(path, siteUrl).href, ({ html }) => readSearch(html), {
        signal: current.signal,
      });
    },
    cancel,
  };
}

/** La ruta de una búsqueda, o `null` si el texto no tiene nada que buscar. */
function searchPath(text: string) {
  // Una barra, aunque vaya codificada, o un texto de solo puntos llevarían a otra página.
  const words = text
    .replace(/[\\/\s]+/g, " ")
    .trim()
    .slice(0, maxSearchLength)
    .trim();
  return /^[.\s]*$/.test(words) ? null : `/buscar/${encodeURIComponent(words.toWellFormed())}/`;
}
