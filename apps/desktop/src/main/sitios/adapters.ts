import type { SitioId } from "@rice-anime/shared";
import type { SitioAdapter } from "./adapter.ts";
import { createAnimeav1Adapter } from "./animeav1/adapter.ts";
import { createAnimeflvAdapter } from "./animeflv/adapter.ts";
import { createJkanimeAdapter } from "./jkanime/adapter.ts";

/** El adaptador de cada Sitio de la lista. */
export const adapters: Record<SitioId, SitioAdapter> = {
  animeav1: createAnimeav1Adapter(),
  animeflv: createAnimeflvAdapter(),
  jkanime: createJkanimeAdapter(),
};
