import { internetTimeoutMs } from "@rice-anime/shared";

/** Dos sitios sin relación entre sí ni con las Descargas, hechos para esta pregunta: casi no pesan. */
export const connectivityUrls = [
  "https://www.gstatic.com/generate_204",
  "https://cloudflare.com/cdn-cgi/trace",
];

interface InternetCheckOptions {
  urls: string[];
  /** Lo que dice el sistema. Un no es seguro; un sí puede ser una red sin salida. */
  isConnected(): boolean;
  fetch: typeof fetch;
  timeoutMs?: number;
}

/** Comprueba si esta PC tiene internet. */
export const createInternetCheck =
  ({ urls, isConnected, fetch, timeoutMs = internetTimeoutMs }: InternetCheckOptions) =>
  async (): Promise<boolean> => {
    if (!isConnected()) return false;
    const done = new AbortController();
    const signal = AbortSignal.any([done.signal, AbortSignal.timeout(timeoutMs)]);
    try {
      await Promise.any(
        urls.map(async (url) => {
          // Una red que pide entrar en su página manda a otra dirección.
          const response = await fetch(url, { signal, redirect: "manual", cache: "no-store" });
          // Solo importa que contestó. Con el cuerpo a medias, cancelar después una dirección `data:`, como la
          // de los tests, lanza una excepción que nadie captura.
          await response.body?.cancel();
          if (!response.ok) throw new Error(`${url} respondió ${response.status}`);
        }),
      );
      return true;
    } catch {
      return false;
    } finally {
      done.abort();
    }
  };
