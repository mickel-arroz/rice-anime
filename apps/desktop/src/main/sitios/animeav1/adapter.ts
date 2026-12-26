import { animeav1, episodioPaths, fichaPaths, maxSearchLength } from "@rice-anime/shared";
import type { SitioAdapter } from "../adapter.ts";
import { isCloudflareChallenge } from "../cloudflare.ts";
import {
  readAnime,
  readHorario,
  readSearch,
  readServidores,
  readUltimosAgregados,
} from "./reader.ts";

export const createAnimeav1Adapter = (): SitioAdapter => ({
  sitio: animeav1,
  isVerificationPage: isCloudflareChallenge,
  search: (text) => {
    const search = text.trim().slice(0, maxSearchLength).trim();
    // Sin texto, el catálogo los daría todos.
    if (!search) return null;
    const path = `/catalogo?${new URLSearchParams({ search })}`;
    return { path, read: ({ html }) => readSearch(html) };
  },
  ultimosAgregados: () => ({ path: "/", read: ({ html }) => readUltimosAgregados(html) }),
  horario: () => ({ path: "/horario", read: ({ html }) => readHorario(html) }),
  anime: (slug, { known, horario }) => ({
    path: `/${fichaPaths.animeav1(slug)}`,
    read: (page) => readAnime(page, { slug, known, horario }),
  }),
  servidores: ({ slug, number }) => ({
    path: `/${episodioPaths.animeav1(slug, number)}`,
    read: readServidores,
  }),
  // El suyo es "HLS", que no se usa.
  ownPlayers: null,
});
