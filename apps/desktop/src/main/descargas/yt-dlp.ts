import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { EnlaceDirecto } from "./enlaces.ts";
import { forwardedHeaders } from "./reproductor.ts";

const defaultTimeoutMs = 30_000;
/** Lo que puede ocupar lo que cuenta de una página. */
const maxOutput = 16 * 1024 ** 2;

const videoSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  protocol: z.string().default(""),
  /** La lista maestra, si el video es HLS. */
  manifest_url: z.url({ protocol: /^https?$/ }).optional(),
  http_headers: z.record(z.string(), z.string()).default({}),
});
const outputSchema = z.union([
  videoSchema,
  // Una página con varios videos: el primero.
  z.object({ entries: z.tuple([videoSchema], z.unknown()) }).transform(({ entries }) => entries[0]),
]);

/** Busca el Enlace directo en la página de un reproductor, o `null` si no lo encuentra. */
export type AskYtDlp = (playerUrl: string, signal: AbortSignal) => Promise<EnlaceDirecto | null>;

interface YtDlpOptions {
  ytDlp: string;
  referer: string;
  timeoutMs?: number;
}

/** yt-dlp, solo para encontrar el enlace: no baja nada ni escribe en el disco. */
export const createYtDlp =
  ({ ytDlp, referer, timeoutMs = defaultTimeoutMs }: YtDlpOptions): AskYtDlp =>
  async (playerUrl, signal) => {
    const args = [
      // La configuración del Usuario podría pedirle que guarde o ejecute algo.
      ...["--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist"],
      ...["--no-js-runtimes", "--no-warnings", "--socket-timeout", "15", "--referer", referer],
      ...["--format", "b", "--dump-single-json", "--", playerUrl],
    ];
    try {
      const { stdout } = await promisify(execFile)(ytDlp, args, {
        signal,
        timeout: timeoutMs,
        maxBuffer: maxOutput,
        windowsHide: true,
      });
      const video = outputSchema.parse(JSON.parse(stdout));
      const isHls = video.protocol.startsWith("m3u8");
      return {
        // De la maestra se elige después la mejor calidad, con su audio.
        url: (isHls && video.manifest_url) || video.url,
        kind: isHls ? "hls" : "file",
        headers: forwardedHeaders(video.http_headers),
      };
    } catch {
      signal.throwIfAborted();
      // Lo normal: no conoce casi ninguno de estos sitios.
      return null;
    }
  };
