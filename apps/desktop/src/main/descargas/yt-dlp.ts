import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { maxYtDlpOutputBytes, ytDlpSocketTimeoutSeconds, ytDlpTimeoutMs } from "@rice-anime/shared";
import { z } from "zod";
import type { EnlaceDirecto } from "./enlaces.ts";
import { forwardedHeaders } from "./reproductor.ts";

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
}

/** yt-dlp, solo para encontrar el enlace: no baja nada ni escribe en el disco. */
export const createYtDlp =
  ({ ytDlp, referer }: YtDlpOptions): AskYtDlp =>
  async (playerUrl, signal) => {
    const args = [
      // La configuración del Usuario podría pedirle que guarde o ejecute algo.
      ...["--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist"],
      ...[
        "--no-js-runtimes",
        "--no-warnings",
        "--socket-timeout",
        String(ytDlpSocketTimeoutSeconds),
        "--referer",
        referer,
      ],
      ...["--format", "b", "--dump-single-json", "--", playerUrl],
    ];
    try {
      const { stdout } = await promisify(execFile)(ytDlp, args, {
        signal,
        timeout: ytDlpTimeoutMs,
        maxBuffer: maxYtDlpOutputBytes,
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
