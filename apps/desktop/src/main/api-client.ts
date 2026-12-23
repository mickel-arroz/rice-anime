import { healthPath, healthResponse } from "@rice-anime/shared";
import type { ApiStatus } from "../shared/ipc.ts";

const timeoutMs = 5000;
/** Cloudflare puede rechazar los `User-Agent` por defecto de algunas librerías antes del Worker. */
const userAgent = "rice-anime";

interface ApiClientOptions {
  baseUrl: string;
  fetch: typeof fetch;
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** Único lugar del escritorio que habla HTTP con la API. */
export function createApiClient({ baseUrl, fetch }: ApiClientOptions) {
  const urlFor = (path: string) => new URL(path, baseUrl).href;

  /** Rechaza si la API no responde a tiempo; un estado de error no es un rechazo. */
  const request = (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("user-agent", userAgent);
    return fetch(urlFor(path), { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });
  };

  return {
    request,
    /** URL completa de una ruta, para abrirla en el navegador. */
    urlFor,
    async getStatus(): Promise<ApiStatus> {
      try {
        const response = await request(healthPath);
        if (!response.ok) return "unavailable";
        return healthResponse.parse(await response.json()).status;
      } catch {
        return "unavailable";
      }
    },
  };
}
