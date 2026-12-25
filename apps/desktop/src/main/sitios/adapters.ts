import type { SitioId } from "@rice-anime/shared";
import type { SitioAdapter } from "./adapter.ts";
import { createJkanimeAdapter } from "./jkanime/adapter.ts";

/** El adaptador de cada Sitio de la lista. */
export const adapters: Record<SitioId, SitioAdapter> = {
  jkanime: createJkanimeAdapter(),
};
