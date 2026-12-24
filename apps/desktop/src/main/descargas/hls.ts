import { setTimeout as sleep } from "node:timers/promises";
import type { Resolution } from "../../shared/descargas.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import { type MediaList, type Part, readMaster, readMedia } from "./lista-hls.ts";
import type { Relevo } from "./relevo.ts";
import { ConnectionLostError, UnusableEnlaceError } from "./transporte.ts";

export interface HlsOptions {
  fetch: typeof fetch;
  /** Cuánto puede pasar sin que llegue nada. */
  stallMs?: number;
  /** Lo que se espera antes de volver a pedir algo. Cada vez, el doble. */
  retryMs?: number;
}

/** Las veces que se vuelve a pedir un segmento. */
const maxRetries = 3;

/** Una lista HLS, ya con la mejor calidad elegida. */
export interface HlsVideo {
  /** La que anuncia la lista maestra. `null` si no la dice, o no hay maestra. */
  resolution: Resolution | null;
  /** La del video y, si va aparte, la del audio. */
  lists: MediaList[];
}

/** Lo que pide una lista HLS a su Servidor de video. */
export function createHlsClient(
  enlace: EnlaceDirecto,
  signal: AbortSignal,
  { fetch, stallMs = 30_000, retryMs = 1000 }: HlsOptions,
) {
  const { cookie: _, ...withoutCookie } = enlace.headers;
  const { origin } = new URL(enlace.url);

  async function requestOnce({ url, range }: Pick<Part, "url" | "range">) {
    const stalled = new AbortController();
    const timer = setTimeout(() => stalled.abort(new Error("Dejó de llegar el video")), stallMs);
    try {
      const response = await fetch(url, {
        headers: {
          // Las cookies son de ese sitio, y los segmentos pueden estar en otro.
          ...(new URL(url).origin === origin ? enlace.headers : withoutCookie),
          "accept-encoding": "identity",
          ...(range && { range: `bytes=${range.start}-${range.start + range.length - 1}` }),
        },
        signal: AbortSignal.any([signal, stalled.signal]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new StatusError(response.status);
      }
      const chunks: Uint8Array[] = [];
      for await (const chunk of response.body ?? []) {
        timer.refresh();
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      // Un Servidor puede no hacer caso al rango y enviarlo todo.
      const isWhole = range !== null && response.status === 200;
      const wanted = isWhole ? bytes.subarray(range.start, range.start + range.length) : bytes;
      if (range && wanted.length !== range.length) throw new Error("Llegó un trozo incompleto");
      return { bytes: wanted, url: response.url || url };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Lo pide, y si falla insiste. Lo que el Servidor no tiene no va a aparecer. */
  async function request(part: Pick<Part, "url" | "range">) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await requestOnce(part);
      } catch (error) {
        signal.throwIfAborted();
        const status = error instanceof StatusError ? error.status : null;
        const isFinal = status !== null && status < 500 && status !== 408 && status !== 429;
        if (isFinal || attempt === maxRetries) {
          if (status !== null) throw new UnusableEnlaceError(`Respondió ${status}`);
          throw new ConnectionLostError("Se cortó la conexión", { cause: error });
        }
        await sleep(retryMs * 2 ** attempt, undefined, { signal });
      }
    }
  }

  async function readList(url: string) {
    const { bytes, url: finalUrl } = await request({ url, range: null });
    return { text: bytes.toString("utf8"), url: finalUrl };
  }

  return {
    /** Elige la mejor calidad y lee sus segmentos. */
    async open(): Promise<HlsVideo> {
      const first = await readList(enlace.url);
      const best = readMaster(first.text, first.url)?.[0];
      if (!best) return { resolution: null, lists: [readMedia(first.text, first.url)] };
      const urls = best.audioUrl ? [best.url, best.audioUrl] : [best.url];
      const lists = await Promise.all(urls.map(readList));
      return {
        resolution: best.resolution,
        lists: lists.map(({ text, url }) => readMedia(text, url)),
      };
    },

    /** Una parte de una lista, ya comprobada. */
    async readPart(part: Part) {
      const { bytes } = await request(part);
      return part.kind === "segment" ? undisguise(bytes) : bytes;
    },
  };
}
export type HlsClient = ReturnType<typeof createHlsClient>;

class StatusError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Respondió ${status}`);
    this.status = status;
  }
}

export interface ServedList {
  url: string;
  /** Baja lo primero que hace falta. Falla si no es un video. */
  check(): Promise<void>;
  /** Se entregó cada segmento, entero. */
  isComplete(): boolean;
}

/** Sirve una lista en esta PC, para ffmpeg. `onFailed` avisa de la primera parte que no se consigue. */
export function serveList(
  relevo: Relevo,
  client: HlsClient,
  list: MediaList,
  onFailed: (error: unknown) => void,
): ServedList {
  const delivered = new Set<number>();
  const firstSegment = list.parts.findIndex(({ kind }) => kind !== "other");
  let first: Promise<Buffer> | null = null;
  const urls = list.parts.map((part, index) =>
    relevo.serve(async (_request, response) => {
      try {
        const bytes = await ((index === firstSegment && first) || client.readPart(part));
        first = index === firstSegment ? null : first;
        response.setHeader("content-length", bytes.length);
        response.end(bytes, () => delivered.add(index));
      } catch (error) {
        onFailed(error);
        throw error;
      }
    }),
  );
  const text = list.rewrite((index) => urls[index] ?? "");
  return {
    url: relevo.serve((_request, response) =>
      response.setHeader("content-type", "application/vnd.apple.mpegurl").end(text),
    ),
    async check() {
      const part = list.parts[firstSegment];
      if (!part) return;
      first = client.readPart(part);
      await first;
    },
    isComplete: () =>
      list.parts.every(({ kind }, index) => kind === "other" || delivered.has(index)),
  };
}

const tsPacket = 188;
const tsSync = 0x47;
/** Lo que puede ocupar la imagen que va delante. */
const maxDisguise = 64 * 1024;

/**
 * El segmento sin lo que lo disfraza: algunos Servidores lo entregan detrás de una imagen diminuta, y
 * ffmpeg no lo reconoce. Falla si no hay un video; por ejemplo, porque es una página de error.
 */
function undisguise(bytes: Buffer) {
  if (bytes.length < tsPacket) throw new UnusableEnlaceError("Un segmento está vacío");
  const isSync = (at: number) => at >= bytes.length || bytes[at] === tsSync;
  const isStart = (at: number) =>
    bytes[at] === tsSync && isSync(at + tsPacket) && isSync(at + 2 * tsPacket);
  const isMp4 = /^(ftyp|styp|sidx|moof|moov|emsg|prft|mdat)$/.test(bytes.toString("latin1", 4, 8));
  const isAudio =
    bytes.toString("latin1", 0, 3) === "ID3" || (bytes.readUInt16BE(0) & 0xffe0) === 0xffe0;
  if (isMp4 || isAudio) return bytes;
  const last = Math.min(maxDisguise, bytes.length - tsPacket);
  for (let at = 0; at <= last; at++) if (isStart(at)) return bytes.subarray(at);
  throw new UnusableEnlaceError("Un segmento no es un video");
}
