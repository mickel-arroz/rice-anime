import { pipeline } from "node:stream/promises";
import type { Resolution } from "../../shared/descargas.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import { probeResolution } from "./ffmpeg.ts";
import { createHlsClient, type HlsOptions, serveList } from "./hls.ts";
import { type Answer, openRelevo } from "./relevo.ts";

/** Lo que se espera a saber las medidas de un video. */
const defaultTimeoutMs = 20_000;

/** Las medidas del video de un enlace, o `null` si no se pueden saber. Solo falla si se cancela. */
export type Measure = (enlace: EnlaceDirecto, signal: AbortSignal) => Promise<Resolution | null>;

interface MeasureOptions extends HlsOptions {
  ffprobe: string;
  timeoutMs?: number;
}

export const createMeasure =
  ({ ffprobe, timeoutMs = defaultTimeoutMs, ...hlsOptions }: MeasureOptions): Measure =>
  async (enlace, signal) => {
    const done = new AbortController();
    const stopped = AbortSignal.any([signal, done.signal, AbortSignal.timeout(timeoutMs)]);
    const relevo = await openRelevo();
    try {
      if (enlace.kind === "file") {
        const url = relevo.serve(forward(enlace, stopped, hlsOptions.fetch));
        return await probeResolution(ffprobe, { url, isHls: false, signal: stopped });
      }
      const client = createHlsClient(enlace, stopped, hlsOptions);
      const { resolution, lists } = await client.open();
      const [list] = lists;
      if (resolution || !list) return resolution;
      const { url } = serveList(relevo, client, list, () => {});
      return await probeResolution(ffprobe, { url, isHls: true, signal: stopped });
    } catch (error) {
      signal.throwIfAborted();
      console.warn("No se pudo medir un video:", error instanceof Error ? error.name : error);
      return null;
    } finally {
      done.abort();
      relevo.close();
    }
  };

/** Pasa cada petición al Servidor de video, con las cabeceras del reproductor. */
const forward =
  ({ url, headers }: EnlaceDirecto, signal: AbortSignal, request: typeof fetch): Answer =>
  async ({ headers: { range } }, response) => {
    const upstream = await request(url, {
      headers: { ...headers, "accept-encoding": "identity", ...(range && { range }) },
      signal,
    });
    for (const name of ["content-length", "content-range", "accept-ranges"]) {
      const value = upstream.headers.get(name);
      if (value) response.setHeader(name, value);
    }
    response.writeHead(upstream.status);
    // ffprobe corta en cuanto le basta, y entonces también se corta aquí.
    if (upstream.body) await pipeline(upstream.body, response);
    else response.end();
  };
