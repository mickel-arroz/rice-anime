import {
  apiTimeoutMs,
  healthPath,
  healthResponse,
  sitiosConocidosHeader,
  sitiosConocidosValue,
} from "@rice-anime/shared";
import type { ApiStatus } from "../shared/ipc.ts";

/** Cloudflare puede rechazar los `User-Agent` por defecto de algunas librerías antes del Worker. */
const userAgent = "rice-anime";

interface ApiClientOptions {
  baseUrl: string;
  fetch: typeof fetch;
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** Una petición con cuerpo JSON. */
export const json = (method: string, body: object): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** La API respondió, pero con un error. */
export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;

  constructor(status: number) {
    super(`La API respondió ${status}`);
    this.status = status;
  }
}

/** El dato validado de una respuesta. Rechaza si la API respondió un error u otra cosa. */
export async function readJson<T>(response: Response, schema: { parse(data: unknown): T }) {
  if (!response.ok) throw new ApiError(response.status);
  return schema.parse(await response.json());
}

/** Único lugar del escritorio que habla HTTP con la API. */
export function createApiClient({ baseUrl, fetch }: ApiClientOptions) {
  const urlFor = (path: string) => new URL(path, baseUrl).href;

  /** Rechaza si la API no responde a tiempo; un estado de error no es un rechazo. */
  const request = (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("user-agent", userAgent);
    headers.set(sitiosConocidosHeader, sitiosConocidosValue);
    return fetch(urlFor(path), { ...init, headers, signal: AbortSignal.timeout(apiTimeoutMs) });
  };

  return {
    request,
    /** URL completa de una ruta, para abrirla en el navegador. */
    urlFor,
    async getStatus(): Promise<ApiStatus> {
      try {
        return (await readJson(await request(healthPath), healthResponse)).status;
      } catch {
        return "unavailable";
      }
    },
  };
}
