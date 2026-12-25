import type { SitioId } from "@rice-anime/shared";
import type { SitioAdapter } from "./adapter.ts";
import { createJkanimeAdapter } from "./jkanime/adapter.ts";

/** El adaptador de cada Sitio de la lista. A AnimeAV1 le falta el suyo (#43). */
export const adapters = {
  jkanime: createJkanimeAdapter(),
} satisfies Partial<Record<SitioId, SitioAdapter>>;
