import { setTimeout as sleep } from "node:timers/promises";
import type { Resolution } from "../../shared/descargas.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import { type MediaList, type Part, readMaster, readMedia } from "./lista-hls.ts";
import { inspectBoxes } from "./mp4.ts";
import type { Relevo } from "./relevo.ts";
import {
  announcedSize,
  openConnection,
  statusError,
  TransientEnlaceError,
  UnusableEnlaceError,
} from "./servidor-http.ts";

export interface HlsOptions {
  fetch: typeof fetch;
  /** Cuánto puede pasar sin que llegue nada. */
  stallMs?: number;
  /** Lo que se espera antes de volver a pedir algo. Cada vez, el doble. */
  retryMs?: number;
}

/** Las veces que se vuelve a pedir un segmento. */
const maxRetries = 3;
/** Las veces que un segmento puede llegar dañado antes de creer que el Servidor lo tiene así. */
const maxDamaged = 3;
/** Lo que se espera, como mucho, entre una vez y otra. */
const maxRetryMs = 30_000;
/** Lo que se guarda en memoria de una respuesta: un segmento de 10 s no llega a 20 MB. */
const maxPartBytes = 64 * 1024 ** 2;
const maxListBytes = 8 * 1024 ** 2;

/** Con la bajada empezada, lo que se aguanta sin que llegue un segmento: perderlo sería empezar de cero. */
export interface Patience {
  /** El tiempo que se insiste habiendo internet. */
  limitMs: number;
  /** Sin internet, espera a que vuelva. Dice si hizo falta. */
  waitForInternet(): Promise<boolean>;
}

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

  async function requestOnce({ url, range }: Pick<Part, "url" | "range">, maxBytes: number) {
    if (range && range.length > maxBytes) throw new UnusableEnlaceError("Un trozo es enorme");
    const connection = await openConnection(fetch, url, {
      headers: {
        // Las cookies son de ese sitio, y los segmentos pueden estar en otro.
        ...(new URL(url).origin === origin ? enlace.headers : withoutCookie),
        ...(range && { range: `bytes=${range.start}-${range.start + range.length - 1}` }),
      },
      signal,
      stallMs,
    });
    try {
      const { response } = connection;
      if (!response.ok) throw statusError(response.status);
      // Un Servidor puede no hacer caso al rango y enviarlo todo.
      let skipped = range !== null && response.status === 200 ? range.start : 0;
      let missing = range?.length ?? Number.POSITIVE_INFINITY;
      let received = 0;
      const chunks: Uint8Array[] = [];
      while (missing > 0) {
        const chunk = await connection.read();
        if (!chunk) break;
        const wanted = chunk.subarray(skipped, skipped + missing);
        skipped = Math.max(0, skipped - chunk.length);
        missing -= wanted.length;
        received += wanted.length;
        if (received > maxBytes) throw new UnusableEnlaceError("Un trozo es enorme");
        chunks.push(wanted);
      }
      const isCut = range ? missing > 0 : received < (announcedSize(response.headers) ?? 0);
      if (isCut) throw new TransientEnlaceError("Llegó un trozo incompleto");
      return { bytes: Buffer.concat(chunks), url: response.url || url };
    } finally {
      connection.close();
    }
  }

  /** Cómo pedir una parte. Si un segmento llega dañado falla, para que se pida otra vez. */
  function requesterOf(part: Part) {
    let damaged: Buffer | null = null;
    let count = 0;
    return async () => {
      const { bytes } = await requestOnce(part, maxPartBytes);
      if (part.kind !== "segment") return bytes;
      const segment = inspectSegment(bytes);
      if (segment.state === "whole") return segment.bytes;
      // Si vuelve a llegar igual, es como lo tiene el Servidor.
      const isFinal = damaged?.equals(bytes) || ++count === maxDamaged;
      damaged = bytes;
      if (!isFinal) throw new TransientEnlaceError("Un segmento llegó dañado");
      if (segment.state === "odd") return segment.bytes;
      throw new UnusableEnlaceError("Un segmento no es un video entero");
    };
  }

  /** Lo pide, y si falla insiste. Lo que el Servidor no tiene no va a aparecer. */
  async function request<T>(requestIt: () => Promise<T>) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await requestIt();
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof UnusableEnlaceError || attempt === maxRetries) throw error;
        await sleep(retryMs * 2 ** attempt, undefined, { signal });
      }
    }
  }

  /** Lo mismo, con paciencia: el tiempo sin internet no es culpa del Servidor, y no cuenta. */
  async function requestPatiently<T>(
    requestIt: () => Promise<T>,
    { limitMs, waitForInternet }: Patience,
  ) {
    let onlineMs = 0;
    for (let attempt = 0, isFirst = true; ; attempt++, isFirst = false) {
      const startedAt = performance.now();
      try {
        return await requestIt();
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof UnusableEnlaceError) {
          if (isFirst || !error.isGone) throw error;
          throw new TransientEnlaceError("El enlace caducó durante una pausa", { cause: error });
        }
        if (await waitForInternet()) {
          attempt = -1;
          continue;
        }
        await sleep(Math.min(retryMs * 2 ** attempt, maxRetryMs), undefined, { signal });
        onlineMs += performance.now() - startedAt;
        if (onlineMs >= limitMs) throw error;
      }
    }
  }

  async function readList(url: string) {
    const { bytes, url: finalUrl } = await request(() =>
      requestOnce({ url, range: null }, maxListBytes),
    );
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
    readPart(part: Part, patience?: Patience) {
      const requestIt = requesterOf(part);
      return patience ? requestPatiently(requestIt, patience) : request(requestIt);
    },
  };
}
export type HlsClient = ReturnType<typeof createHlsClient>;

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
  { onFailed, patience }: { onFailed(error: unknown): void; patience?: Patience },
): ServedList {
  const delivered = new Set<number>();
  const firstSegment = list.parts.findIndex(({ kind }) => kind !== "other");
  let first: Promise<Buffer> | null = null;
  const urls = list.parts.map((part, index) =>
    relevo.serve(async (_request, response) => {
      try {
        const bytes = await ((index === firstSegment && first) || client.readPart(part, patience));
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
 * El segmento sin lo que lo disfraza, y si está bien: algunos Servidores lo entregan detrás de una imagen
 * diminuta, y ffmpeg no lo reconoce. `odd` es uno raro que se puede unir, y `bad`, uno que no: está
 * cortado, o no es un video; por ejemplo, porque es una página de error.
 */
function inspectSegment(bytes: Buffer): { state: "whole" | "odd" | "bad"; bytes: Buffer } {
  if (bytes.length < 8) return { state: "bad", bytes };
  if (/^(ftyp|styp|sidx|moof|moov|emsg|prft|mdat)$/.test(bytes.toString("latin1", 4, 8))) {
    const boxes = inspectBoxes(bytes);
    // Con uno cortado, ffmpeg pierde el resto de la pista.
    return { state: boxes === "whole" ? "whole" : boxes === "extra" ? "odd" : "bad", bytes };
  }
  const isAudio =
    bytes.toString("latin1", 0, 3) === "ID3" || (bytes.readUInt16BE(0) & 0xffe0) === 0xffe0;
  if (isAudio) return { state: "whole", bytes };
  const isSync = (at: number) => at >= bytes.length || bytes[at] === tsSync;
  const isStart = (at: number) =>
    bytes[at] === tsSync && isSync(at + tsPacket) && isSync(at + 2 * tsPacket);
  const last = Math.min(maxDisguise, bytes.length - tsPacket);
  for (let at = 0; at <= last; at++) {
    if (isStart(at)) {
      const packets = bytes.subarray(at);
      return { state: hasWholePackets(packets) ? "whole" : "odd", bytes: packets };
    }
  }
  return { state: "bad", bytes };
}

function hasWholePackets(bytes: Buffer) {
  if (bytes.length % tsPacket !== 0) return false;
  for (let at = 0; at < bytes.length; at += tsPacket) if (bytes[at] !== tsSync) return false;
  return true;
}
