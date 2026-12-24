import { DiskError, type PartialFile } from "../file-guard.ts";
import { FfmpegError, joinHls } from "./ffmpeg.ts";
import { createHlsClient, type HlsOptions, serveList } from "./hls.ts";
import { openRelevo } from "./relevo.ts";
import { ConnectionLostError, type Transport, UnusableEnlaceError } from "./transporte.ts";

/** Lo que puede durar de menos el archivo respecto a lo que anuncia su lista, que redondea. */
const durationTolerance = { ratio: 0.01, seconds: 2 };

/**
 * Baja una lista HLS en su mejor calidad y la une en un MP4. No se reanuda: si se corta, empieza de
 * nuevo.
 */
export const createHlsTransport =
  ({ ffmpeg, ...hlsOptions }: HlsOptions & { ffmpeg: string }): Transport =>
  async (enlace, { signal, openFile, onProgress }) => {
    // Lo primero que falla detiene lo demás. Con un segmento perdido, ffmpeg seguiría sin quejarse.
    const failed = new AbortController();
    const stopped = AbortSignal.any([signal, failed.signal]);
    const client = createHlsClient(enlace, stopped, hlsOptions);
    const relevo = await openRelevo();
    let file: PartialFile | undefined;
    try {
      const { lists } = await client.open();
      const served = lists.map((list) =>
        serveList(relevo, client, list, (error) => failed.abort(error)),
      );
      await Promise.all(served.map((list) => list.check()));

      file = await openFile(null);
      const { sizeBytes, durationSeconds } = await joinHls(ffmpeg, {
        inputs: served.map(({ url }) => url),
        fd: file.fd,
        signal: stopped,
        onProgress: (writtenBytes) => onProgress(writtenBytes, null),
      });
      const announced = Math.max(...lists.map((list) => list.durationSeconds));
      const missing = announced - durationSeconds;
      if (
        !served.every((list) => list.isComplete()) ||
        !(missing <= announced * durationTolerance.ratio + durationTolerance.seconds)
      ) {
        throw new UnusableEnlaceError(`Dura ${durationSeconds} s de los ${announced} que anuncia`);
      }
      return { file, sizeBytes, extension: "mp4" };
    } catch (error) {
      await file?.close().catch(() => {});
      signal.throwIfAborted();
      const cause = failed.signal.aborted ? failed.signal.reason : error;
      if (cause instanceof FfmpegError) {
        if (cause.isDiskFull) throw new DiskError("no-space", "el MP4", cause);
        throw new UnusableEnlaceError(cause.message, { cause });
      }
      // Todavía no se bajaba nada: no es que se cortara.
      if (!file && cause instanceof ConnectionLostError) {
        throw new UnusableEnlaceError("El Servidor de video no responde", { cause });
      }
      throw cause;
    } finally {
      // Lo que ffmpeg dejó pedido ya no hace falta.
      failed.abort();
      relevo.close();
    }
  };
