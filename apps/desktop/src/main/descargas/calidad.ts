import { pipeline } from "node:stream/promises";
import type { EnlaceDirecto } from "./enlaces.ts";
import { type Medidas, probeVideo } from "./ffmpeg.ts";
import { createHlsClient, type HlsOptions, serveList } from "./hls.ts";
import { type Answer, openRelevo } from "./relevo.ts";
import {
  fetchError,
  isTransientStatus,
  statusError,
  TransientEnlaceError,
} from "./servidor-http.ts";

/** Lo que se espera a saber las medidas de un video. */
const defaultTimeoutMs = 20_000;

/**
 * Las medidas del video de un enlace, o `null` si no se pueden saber. Si es solo por ahora falla con
 * `TransientEnlaceError`.
 */
export type Measure = (enlace: EnlaceDirecto, signal: AbortSignal) => Promise<Medidas | null>;

interface MeasureOptions extends HlsOptions {
  ffprobe: string;
  timeoutMs?: number;
}

export const createMeasure =
  ({ ffprobe, timeoutMs = defaultTimeoutMs, ...hlsOptions }: MeasureOptions): Measure =>
  async (enlace, signal) => {
    const done = new AbortController();
    const tooLate = AbortSignal.timeout(timeoutMs);
    const stopped = AbortSignal.any([signal, done.signal, tooLate]);
    /** Lo que falló al pedir el video: ffprobe solo sabe que no le llegó. */
    let failure: unknown;
    const onFailed = (error: unknown) => {
      failure ??= error;
    };
    const relevo = await openRelevo();
    try {
      if (enlace.kind === "file") {
        const url = relevo.serve(forward(enlace, stopped, hlsOptions.fetch, onFailed));
        return await probeVideo(ffprobe, { url, isHls: false, signal: stopped });
      }
      const client = createHlsClient(enlace, stopped, hlsOptions);
      const { resolution, lists } = await client.open();
      const [list] = lists;
      const durationSeconds = list?.durationSeconds ?? null;
      if (resolution || !list) return { resolution, durationSeconds };
      const { url } = serveList(relevo, client, list, onFailed);
      const probed = await probeVideo(ffprobe, { url, isHls: true, signal: stopped });
      return { resolution: probed.resolution, durationSeconds };
    } catch (error) {
      signal.throwIfAborted();
      const cause = failure ?? error;
      console.warn("No se pudo medir un video:", cause instanceof Error ? cause.name : cause);
      if (cause instanceof TransientEnlaceError) throw cause;
      // ffprobe tiene su propio límite, y entonces termina a la fuerza.
      if (tooLate.aborted || (error as { killed?: boolean }).killed) {
        throw new TransientEnlaceError("El Servidor de video tarda demasiado", { cause });
      }
      return null;
    } finally {
      done.abort();
      relevo.close();
    }
  };

/** Pasa cada petición al Servidor de video, con las cabeceras del reproductor. */
const forward =
  (
    { url, headers }: EnlaceDirecto,
    signal: AbortSignal,
    request: typeof fetch,
    onFailed: (error: unknown) => void,
  ): Answer =>
  async ({ headers: { range } }, response) => {
    const upstream = await request(url, {
      headers: { ...headers, "accept-encoding": "identity", ...(range && { range }) },
      signal,
    }).catch((error) => {
      if (!signal.aborted) onFailed(fetchError(error));
      throw error;
    });
    if (isTransientStatus(upstream.status)) onFailed(statusError(upstream.status));
    for (const name of ["content-length", "content-range", "accept-ranges"]) {
      const value = upstream.headers.get(name);
      if (value) response.setHeader(name, value);
    }
    response.writeHead(upstream.status);
    // ffprobe corta en cuanto le basta, y entonces también se corta aquí.
    if (upstream.body) await pipeline(upstream.body, response);
    else response.end();
  };
