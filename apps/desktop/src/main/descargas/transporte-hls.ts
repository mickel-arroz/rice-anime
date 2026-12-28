import {
  durationTolerance,
  maxAheadSegments,
  maxGapSeconds,
  segmentPatienceMs,
} from "@rice-anime/shared";
import { DiskError, type PartialFile } from "../file-guard.ts";
import { FfmpegError, joinHls } from "./ffmpeg.ts";
import { createHlsClient, type HlsOptions, serveList } from "./hls.ts";
import { readMp4 } from "./mp4.ts";
import { openRelevo } from "./relevo.ts";
import { DefectiveVideoError, TransientEnlaceError, UnusableEnlaceError } from "./servidor-http.ts";
import type { Transport } from "./transporte.ts";

interface HlsTransportOptions extends HlsOptions {
  ffmpeg: string;
  patienceMs?: number;
}

/**
 * Baja una lista HLS en su mejor calidad y la une en un MP4. Un corte la pausa: ffmpeg espera al relevo,
 * que sigue pidiendo el segmento. No se reanuda: si se detiene, empieza de nuevo.
 */
export const createHlsTransport =
  ({ ffmpeg, patienceMs = segmentPatienceMs, ...hlsOptions }: HlsTransportOptions): Transport =>
  async (enlace, { signal, openFile, onProgress, waitForInternet, conexiones }) => {
    // Lo primero que falla detiene lo demás. Con un segmento perdido, ffmpeg seguiría sin quejarse.
    const failed = new AbortController();
    const stopped = AbortSignal.any([signal, failed.signal]);
    const client = createHlsClient(enlace, stopped, { ...hlsOptions, conexiones });
    const relevo = await openRelevo();
    let file: PartialFile | undefined;
    let writtenBytes = 0;
    /** La espera a que vuelva internet: el video y el audio pueden cortarse a la vez. */
    let pause: Promise<boolean> | null = null;
    const patience = {
      limitMs: patienceMs,
      async waitForInternet() {
        pause ??= waitForInternet(stopped).finally(() => {
          pause = null;
        });
        const hasWaited = await pause;
        if (hasWaited) onProgress(writtenBytes, null);
        return hasWaited;
      },
    };
    try {
      const { lists } = await client.open();
      const ahead = Math.floor(maxAheadSegments / lists.length);
      const onFailed = (error: unknown) => failed.abort(error);
      const served = lists.map((list) =>
        serveList(relevo, client, list, { onFailed, patience, ahead }),
      );
      await Promise.all(served.map((list) => list.check()));

      file = await openFile(null);
      const { sizeBytes } = await joinHls(ffmpeg, {
        inputs: served.map(({ url }) => url),
        fd: file.fd,
        signal: stopped,
        onProgress: (bytes) => {
          writtenBytes = bytes;
          // ffmpeg lo sigue contando durante la pausa, y taparía por qué espera.
          if (!pause) onProgress(writtenBytes, null);
        },
      });
      const { isWhole, tracks } = await readMp4(file.read, sizeBytes);
      if (!isWhole || !served.every((list) => list.isComplete())) {
        throw new TransientEnlaceError("El video unido no está entero");
      }
      // Cada pista con su lista: ffmpeg termina bien aunque a una le falte la mitad.
      const [video, audio = video] = lists;
      for (const { kind, seconds, longestSeconds } of tracks) {
        const announced = (kind === "video" ? video : audio)?.durationSeconds ?? 0;
        const tolerated = announced * durationTolerance.ratio + durationTolerance.seconds;
        if (longestSeconds > maxGapSeconds) {
          throw new DefectiveVideoError(`A la pista ${kind} le faltan ${longestSeconds} s`);
        }
        if (!(announced - seconds <= tolerated)) {
          throw new DefectiveVideoError(`La pista ${kind} dura ${seconds} s de ${announced}`);
        }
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
      throw cause;
    } finally {
      // Lo que ffmpeg dejó pedido ya no hace falta.
      failed.abort();
      relevo.close();
    }
  };
