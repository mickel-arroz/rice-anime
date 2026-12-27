import { animeav1, episodioPaths, fichaPaths, maxSearchLength } from "@rice-anime/shared";
import type { SitioAdapter } from "../adapter.ts";
import { isCloudflareChallenge } from "../cloudflare.ts";
import { readAnime, readHorario, readInicio, readSearch, readServidores } from "./reader.ts";

export const createAnimeav1Adapter = (): SitioAdapter => ({
  sitio: animeav1,
  isVerificationPage: isCloudflareChallenge,
  search: (text, page) => {
    const search = text.trim().slice(0, maxSearchLength).trim();
    // Sin texto, el catálogo los daría todos.
    if (!search) return null;
    const query = new URLSearchParams({ search, ...(page > 1 && { page: `${page}` }) });
    return { path: `/catalogo?${query}`, read: ({ html }) => readSearch(html, page) };
  },
  inicio: () => ({
    path: "/",
    read: ({ html }) => {
      const inicio = readInicio(html);
      // Siempre trae alguno: si no se entiende ninguno cambió esa lista, y lo demás sigue sirviendo.
      if (inicio.nuevos.length === 0) {
        console.error(`El inicio de ${animeav1.name} no trae los Animes recién añadidos`);
      }
      return inicio;
    },
  }),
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
