import { setTimeout as sleep } from "node:timers/promises";
import {
  episodioPaths,
  fichaPaths,
  jkanime,
  jkanimeListPauseMs,
  maxSearchLength,
} from "@rice-anime/shared";
import type { SitioAdapter } from "../adapter.ts";
import { isCloudflareChallenge } from "../cloudflare.ts";
import { readAnimeWithEpisodios } from "./anime.ts";
import {
  playersPath,
  playerTab,
  readSearch,
  readServidores,
  readUltimosAgregados,
} from "./reader.ts";

interface JkanimeOptions {
  /** Entre una página de la lista de Episodios y la siguiente. */
  pause?: () => Promise<void>;
}

export const createJkanimeAdapter = ({
  pause = () => sleep(jkanimeListPauseMs),
}: JkanimeOptions = {}): SitioAdapter => ({
  sitio: jkanime,
  isVerificationPage: isCloudflareChallenge,
  search: (text) => {
    const path = searchPath(text);
    return path === null ? null : { path, read: ({ html }) => readSearch(html) };
  },
  // No publica una lista de Animes recién añadidos.
  inicio: () => ({
    path: "/",
    read: ({ html }) => ({ ultimos: readUltimosAgregados(html), nuevos: [] }),
  }),
  horario: () => null,
  anime: (slug, options) => ({
    path: `/${fichaPaths.jkanime(slug)}`,
    read: (page) => readAnimeWithEpisodios(page, { ...options, pause }),
  }),
  servidores: ({ slug, number }) => ({
    path: `/${episodioPaths.jkanime(slug, number)}`,
    read: readServidores,
  }),
  ownPlayers: { path: playersPath, buttonOf: playerTab },
});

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
