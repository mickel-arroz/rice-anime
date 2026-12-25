import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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

/** Un código de tiempo de AV1 bien escrito: su OBU de metadatos entero. */
const timecode = Buffer.from("2a12057040010000000000000000000000000000", "hex");
/** El mismo, como lo escribe `av1_nvenc`: detrás de sus datos van ceros, donde toca el 1 que lo cierra. */
export const badTimecode = Buffer.from("2a12057040000000000000000000000000000080", "hex");
/** El brillo de un video HDR: también son metadatos, y estos no sobran. */
export const contentLight = Buffer.from("2a060103e8019080", "hex");

interface Av1Options {
  /** Los metadatos que lleva cada imagen. */
  metadata?: ("bad-timecode" | "timecode" | "content-light")[];
  /** En una lista HLS, `<name>.m3u8`, con segmentos de un segundo. Sin más, un MP4: `<name>.mp4`. */
  hls?: boolean;
}

/** Un video AV1 de prueba de dos segundos, con sonido; el MP4, también con subtítulos y capítulos. */
export function sampleAv1(dir: string, name: string, { metadata = [], hls }: Av1Options = {}) {
  const folder = join(dir, name);
  mkdirSync(folder);
  const input = ["-f", "lavfi", "-i", "testsrc=size=128x72:rate=24"];
  const codec = ["-c:v", "libaom-av1", "-cpu-used", "8", "-g", "24", "-pix_fmt", "yuv420p10le"];
  ffmpeg([...input, "-t", "2", ...codec, "solo.ivf"], folder);
  const obus = metadata.map((kind) => (kind === "content-light" ? contentLight : timecode));
  writeFileSync(join(folder, "video.ivf"), withObus(readFileSync(join(folder, "solo.ivf")), obus));
  writeFileSync(join(folder, "texto.srt"), "1\n00:00:00,000 --> 00:00:01,000\nHola\n");
  const chapters = ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1\nSTART=0\nEND=1\ntitle=Inicio\n";
  writeFileSync(join(folder, "capitulos.txt"), chapters);
  const audio = ["-f", "lavfi", "-t", "2", "-i", "sine=frequency=440"];
  const more = hls ? [] : ["-i", "texto.srt", "-i", "capitulos.txt"];
  const text = hls ? [] : ["-map", "2:s", "-map_chapters", "3"];
  const tracks = ["-map", "0:v", "-map", "1:a", ...text];
  const codecs = ["-c:v", "copy", "-c:a", "aac", ...(hls ? [] : ["-c:s", "mov_text"])];
  const segments = ["-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", `${name}-init.mp4`];
  const output = hls
    ? ["-f", "hls", "-hls_time", "1", "-hls_list_size", "0", ...segments]
    : ["-movflags", "+faststart"];
  const file = hls ? ["-hls_segment_filename", `${name}-%d.m4s`, `${name}.m3u8`] : [`${name}.mp4`];
  ffmpeg(["-i", "video.ivf", ...audio, ...more, ...tracks, ...codecs, ...output, ...file], folder);
  const files = readFolder(folder);
  // Se estropean al final: ffmpeg no marcaría bien las imágenes de un video que ya no entiende.
  if (metadata.includes("bad-timecode"))
    for (const bytes of Object.values(files))
      for (let at = bytes.indexOf(timecode); at !== -1; at = bytes.indexOf(timecode, at))
        badTimecode.copy(bytes, at);
  return files;
}

/** Mete esos OBU en cada imagen de un IVF, detrás del que la abre. */
function withObus(ivf: Buffer, obus: Buffer[]) {
  const [fileHeader, frameHeader, opening] = [32, 12, 2];
  const parts = [ivf.subarray(0, fileHeader)];
  for (let at = fileHeader; at < ivf.length; ) {
    const header = Buffer.from(ivf.subarray(at, at + frameHeader));
    const frame = ivf.subarray(at + frameHeader, at + frameHeader + header.readUInt32LE(0));
    const added = Buffer.concat([frame.subarray(0, opening), ...obus, frame.subarray(opening)]);
    header.writeUInt32LE(added.length, 0);
    parts.push(header, added);
    at += frameHeader + frame.length;
  }
  return Buffer.concat(parts);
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

/** Las huellas de lo que se ve y se oye en un video, con sus tiempos, y las de sus demás pistas. */
export function contentOf(file: string) {
  const hashes = ["-f", "framemd5", "-"];
  const run = (args: string[]) =>
    execFileSync(herramientas?.ffmpeg ?? "", ["-loglevel", "error", "-i", file, ...args], {
      encoding: "utf8",
      windowsHide: true,
    });
  return {
    decoded: run(["-map", "0:v", "-map", "0:a", ...hashes]),
    subtitles: run(["-map", "0:s?", "-c", "copy", ...hashes]),
    metadata: run(["-f", "ffmetadata", "-"]),
  };
}

/**
 * Lo que ve de un AV1 quien lo lee por hardware: ffmpeg usa el mismo lector para darle las imágenes a la
 * tarjeta gráfica, y aquí no hace falta tener una. `metadata` son las imágenes que aún llevan metadatos.
 */
export function readAsHardware(file: string) {
  const run = (filter: string) =>
    spawnSync(
      herramientas?.ffmpeg ?? "",
      [
        ...["-loglevel", "error", "-i", file, "-map", "0:v", "-c", "copy"],
        ...["-bsf:v", filter, "-f", "framecrc", "-"],
      ],
      { encoding: "utf8", windowsHide: true },
    );
  const framesIn = (text: string) => text.split("\n").filter((line) => /^0,/.test(line)).length;
  const { stdout, stderr } = run("trace_headers");
  return {
    frames: framesIn(stdout),
    // Sin arreglar hay uno por imagen, y todos dicen lo mismo.
    error: stderr.split("\n")[0],
    metadata: framesIn(run("filter_units=pass_types=5").stdout),
  };
}
