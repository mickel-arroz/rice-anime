import { animeav1, maxSearchLength } from "@rice-anime/shared";
import type { SitioAdapter } from "../adapter.ts";
import { isCloudflareChallenge } from "../cloudflare.ts";
import { readAnime, readSearch } from "./reader.ts";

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
  anime: (slug, { known }) => ({
    path: `/media/${slug}`,
    read: (page) => readAnime(page, known),
  }),
  // Lo que todavía no lee. Nadie se lo pide: la Revisión y las Descargas dejan fuera las Fichas de
  // AnimeAV1 mientras `sitioDeRevision` y `sitioDeDescargas` sean jkanime.
  ultimosAgregados: () => notReadYet("los Últimos agregados", "#44"),
  servidores: () => notReadYet("los Servidores de video", "#48"),
  ownPlayers: null,
});

function notReadYet(what: string, ticket: string): never {
  throw new Error(`AnimeAV1 todavía no lee ${what} (${ticket})`);
}
