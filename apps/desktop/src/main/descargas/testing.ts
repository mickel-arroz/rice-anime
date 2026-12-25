import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findHerramientas, preparedDir } from "./herramientas.ts";

/**
 * ffmpeg y yt-dlp, para los tests que los usan. Sin prepararlos con `pnpm tools`, esos tests se omiten
 * y se dice; en CI, fallan.
 */
export const herramientas = findHerramientas(
  preparedDir(join(import.meta.dirname, "../../../tools")),
);
if (!herramientas) {
  const problem = "Faltan ffmpeg y yt-dlp: corre `pnpm tools`";
  if (process.env.CI) throw new Error(problem);
  console.warn(`${problem}. Se omiten los tests que los usan.`);
}

/** Para los tests que arrancan programas de verdad: con la PC ocupada tardan más de lo normal. */
export const withPrograms = { skip: !herramientas, timeout: 30_000 };

interface SampleOptions {
  size?: string;
  seconds?: number;
  streams?: "all" | "video" | "audio";
  /** Con un comienzo común y sin TS, como VOE. */
  fmp4?: boolean;
}

/** Los archivos de un video de prueba en HLS, con segmentos de un segundo: `<name>.m3u8` y los demás. */
export function sampleHls(dir: string, name: string, options: SampleOptions = {}) {
  const { size = "320x180", seconds = 4, streams = "all", fmp4 = false } = options;
  // macOS trae otra compilación de ffmpeg.
  const h264 = process.platform === "darwin" ? "h264_videotoolbox" : "libopenh264";
  const video = ["-f", "lavfi", "-i", `testsrc=size=${size}:rate=24`];
  const audio = ["-f", "lavfi", "-i", "sine=frequency=440"];
  const videoCodec = ["-c:v", h264, "-pix_fmt", "yuv420p", "-g", "24"];
  const audioCodec = ["-c:a", "aac"];
  const extension = fmp4 ? "m4s" : "ts";
  const folder = join(dir, name);
  mkdirSync(folder);
  ffmpeg(
    [
      ...(streams !== "audio" ? video : []),
      ...(streams !== "video" ? audio : []),
      ...["-t", String(seconds)],
      ...(streams !== "audio" ? videoCodec : []),
      ...(streams !== "video" ? audioCodec : []),
      ...["-f", "hls", "-hls_time", "1", "-hls_list_size", "0"],
      ...(fmp4 ? ["-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", `${name}-init.mp4`] : []),
      ...["-hls_segment_filename", `${name}-%d.${extension}`],
      `${name}.m3u8`,
    ],
    folder,
  );
  return readFolder(folder);
}

/** Un MP4 de prueba, con el índice al principio. Uno largo, con pocas imágenes, pesa poco. */
export function sampleMp4(dir: string, size: string, { seconds = 1, rate = 24 } = {}) {
  const file = `${size}.mp4`;
  const input = ["-f", "lavfi", "-i", `testsrc=size=${size}:rate=${rate}`];
  const output = ["-t", String(seconds), "-c:v", "mpeg4", "-movflags", "+faststart", file];
  ffmpeg([...input, ...output], dir);
  return readFileSync(join(dir, file));
}

const readFolder = (folder: string) =>
  Object.fromEntries(
    readdirSync(folder).map((file) => [`/${file}`, readFileSync(join(folder, file))]),
  );

/** Escribe en esa carpeta. */
const ffmpeg = (args: string[], cwd: string) =>
  execFileSync(herramientas?.ffmpeg ?? "", ["-loglevel", "error", ...args], {
    cwd,
    windowsHide: true,
  });

/** Lo que cuenta ffprobe de un video: sus pistas, lo que dura y las imágenes que se pueden leer. */
export function inspect(file: string) {
  const args = ["-v", "error", "-count_frames", "-show_format", "-show_streams", "-of", "json"];
  const { streams, format } = JSON.parse(
    execFileSync(herramientas?.ffprobe ?? "", [...args, file], { encoding: "utf8" }),
  ) as { streams: Record<string, string | number>[]; format: { duration: string } };
  return {
    streams: streams.map(({ codec_name }) => codec_name),
    height: streams[0]?.height,
    seconds: Math.round(Number(format.duration)),
    frames: Number(streams[0]?.nb_read_frames),
  };
}

/** La imagen diminuta detrás de la que algunos Servidores esconden cada segmento. */
export const bmp = Buffer.concat([
  Buffer.from("424d3a000000000000003600000028000000", "hex"),
  Buffer.alloc(40),
]);
