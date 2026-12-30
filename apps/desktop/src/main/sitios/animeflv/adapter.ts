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
    read: ({ html }) => {
      const inicio = readInicio(html);
      // Siempre trae alguno: si no se entiende ninguno cambió esa lista, y lo demás sigue sirviendo.
      if (inicio.nuevos.length === 0) {
        console.error(`El inicio de ${animeflv.name} no trae los Animes recién añadidos`);
      }
      return inicio;
    },
  }),
  horario: () => ({ path: "/horario/", read: ({ html }) => readHorario(html) }),
  anime: (slug, { known, horario }) => ({
    path: `/${fichaPaths.animeflv(slug)}`,
    read: (page) => readAnime(page, { slug, known, horario }),
  }),
  servidores: ({ slug, number }) => ({
    path: `/${episodioPaths.animeflv(slug, number)}`,
    read: readServidores,
  }),
  // Todos son de otras webs.
  ownPlayers: null,
});
