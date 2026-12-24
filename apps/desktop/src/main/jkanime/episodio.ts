import type { JkanimeReading } from "../../shared/jkanime.ts";
import type { JkanimeBrowser } from "./browser.ts";
import { readServidores, type Servidor } from "./reader.ts";

interface EpisodioReaderOptions {
  browser: Pick<JkanimeBrowser, "read">;
  siteUrl: string;
}

/**
 * Lee los Servidores de video de un Episodio. Si jkanime pide la Verificación anti-bots, espera lo que
 * haga falta a que el Usuario la pase. Solo se le notifica cuando empieza a hacer falta, y no por cada
 * Episodio que la encuentra pendiente.
 */
export const createEpisodioReader =
  ({ browser, siteUrl }: EpisodioReaderOptions) =>
  (
    { slug, number }: { slug: string; number: number },
    signal: AbortSignal,
  ): Promise<JkanimeReading<Servidor[]>> =>
    browser.read(new URL(`/${slug}/${number}/`, siteUrl).href, readServidores, { signal });
