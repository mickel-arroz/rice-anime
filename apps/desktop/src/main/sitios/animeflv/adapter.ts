import { animeflv, episodioPaths, fichaPaths, maxSearchLength } from "@rice-anime/shared";
import type { SitioAdapter } from "../adapter.ts";
import { isCloudflareChallenge } from "../cloudflare.ts";
import { readAnime, readHorario, readInicio, readSearch, readServidores } from "./reader.ts";

export const createAnimeflvAdapter = (): SitioAdapter => ({
  sitio: animeflv,
  isVerificationPage: isCloudflareChallenge,
  search: (text, page) => {
    const q = text.trim().slice(0, maxSearchLength).trim();
    // Sin texto, el directorio los daría todos.
    if (!q) return null;
    const query = new URLSearchParams({ q, ...(page > 1 && { page: `${page}` }) });
    return { path: `/browse/?${query}`, read: ({ html }) => readSearch(html, page) };
  },
  inicio: () => ({
    path: "/",
    read: ({ html }) => readInicio(html),
  }),
  horario: () => ({ path: "/horario/", read: ({ html }) => readHorario(html) }),
  anime: (slug, { known, horario }) => ({
    path: `/${fichaPaths.animeflv(slug)}`,
    read: (page) => readAnime(page, { slug, known, horario }),
  }),
  servidores: ({ slug, number }) => ({
    path: `/${episodioPaths.animeflv(slug, number)}`,
    read: (page) => readServidores(page, { slug, number }),
  }),
  // Todos son de otras webs.
  ownPlayers: null,
});
