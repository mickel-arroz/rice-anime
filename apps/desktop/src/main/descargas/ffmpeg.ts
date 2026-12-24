import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import type { Resolution } from "../../shared/descargas.ts";

/** Lo que se sabe de un video sin bajarlo. */
export interface Medidas {
  resolution: Resolution | null;
  durationSeconds: number | null;
}

/** Solo hablan con el relevo, que ya comprobó qué es cada cosa: aquí sobran las extensiones. */
const network = ["-protocol_whitelist", "http,tcp,crypto"];
const hlsInput = ["-f", "hls", "-extension_picky", "0", "-allowed_segment_extensions", "ALL"];

const probeTimeoutMs = 15_000;
/** Lo que se guarda de sus errores. */
const maxErrorLength = 2000;

/** ffmpeg no terminó bien. */
export class FfmpegError extends Error {
  override name = "FfmpegError";
  /** Porque no cabía en el disco. */
  readonly isDiskFull: boolean;

  constructor(code: number | null, errors: string) {
    super(`ffmpeg terminó con ${code}: ${errors}`);
    this.isDiskFull = /no space left/i.test(errors);
  }
}

interface JoinOptions {
  /** Listas HLS. Si hay dos, la segunda es la del audio. */
  inputs: string[];
  /** El archivo, ya abierto y vacío: ffmpeg no llega a saber su ruta. */
  fd: number;
  signal: AbortSignal;
  onProgress(writtenBytes: number): void;
}

/** Une una lista HLS en un MP4, sin volver a codificar. Al terminar, ffmpeg ya no usa el archivo. */
export async function joinHls(ffmpeg: string, { inputs, fd, signal, onProgress }: JoinOptions) {
  signal.throwIfAborted();
  const audio = inputs.length > 1 ? "1:a:0" : "0:a:0?";
  const args = [
    ...["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error"],
    ...["-progress", "pipe:2", "-stats_period", "0.5"],
    ...inputs.flatMap((url) => [...network, ...hlsInput, "-i", url]),
    ...["-map", "0:v:0", "-map", audio, "-c", "copy", "-f", "mp4", "fd:"],
  ];
  const child = spawn(ffmpeg, args, { stdio: ["ignore", fd, "pipe"], windowsHide: true });
  const ended = Promise.withResolvers<number | null>();
  child.once("error", ended.reject).once("close", ended.resolve);
  const kill = () => child.kill();
  signal.addEventListener("abort", kill, { once: true });

  const progress = new Map<string, string>();
  let errors = "";
  let rest = "";
  child.stderr?.setEncoding("utf8").on("data", (text: string) => {
    const lines = (rest + text).split(/\r?\n/);
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const [, key, value = ""] = /^([a-z_0-9]+)=\s*(.*)$/.exec(line) ?? [];
      if (!key) errors = `${errors}${line}\n`.slice(-maxErrorLength);
      else progress.set(key, value);
      if (key === "progress") onProgress(Number(progress.get("total_size")) || 0);
    }
  });

  try {
    const code = await ended.promise;
    signal.throwIfAborted();
    if (code !== 0) throw new FfmpegError(code, errors);
  } finally {
    signal.removeEventListener("abort", kill);
  }
  return {
    sizeBytes: Number(progress.get("total_size")),
    durationSeconds: Number(progress.get("out_time_us")) / 1e6,
  };
}

/** Lo que mide el video. Falla si no se le entiende ninguno. */
export async function probeVideo(
  ffprobe: string,
  { url, isHls, signal }: { url: string; isHls: boolean; signal: AbortSignal },
): Promise<Medidas> {
  const args = [
    ...["-v", "error", "-select_streams", "v:0"],
    ...["-show_entries", "stream=width,height:format=duration"],
    ...["-of", "default=noprint_wrappers=1", ...network, ...(isHls ? hlsInput : []), "-i", url],
  ];
  const { stdout } = await promisify(execFile)(ffprobe, args, {
    signal,
    timeout: probeTimeoutMs,
    windowsHide: true,
  });
  // Una lista HLS puede repetir la pista, una vez por programa: vale la primera.
  const read = (name: string) =>
    Number(new RegExp(`^${name}=([\\d.]+)`, "m").exec(stdout)?.[1]) || null;
  const [width, height] = [read("width"), read("height")];
  return {
    resolution: width && height ? { width, height } : null,
    durationSeconds: read("duration"),
  };
}
