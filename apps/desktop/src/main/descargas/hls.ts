import { setTimeout as sleep } from "node:timers/promises";
import {
  descargaStallMs,
  maxAheadSegmentBytes,
  maxDisguiseBytes,
  maxHlsListBytes,
  maxSegmentBytes,
  maxSegmentDamaged,
  maxSegmentRetries,
  maxSegmentRetryMs,
  segmentRetryMs,
} from "@rice-anime/shared";
import type { Resolution } from "../../shared/descargas.ts";
import { type Conexiones, createConexiones } from "./conexiones.ts";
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

/** Con la bajada empezada, lo que se aguanta sin que llegue un segmento: perderlo sería empezar de cero. */
export interface Patience {
  /** El tiempo que se insiste habiendo internet. */
  limitMs: number;
  /** Sin internet, espera a que vuelva. Dice si hizo falta. */
  waitForInternet(): Promise<boolean>;
}

interface ReadOptions {
  patience?: Patience | undefined;
  /** Lo que puede pesar. Con más, no sirve. */
  maxBytes?: number;
  /** Si alguien la espera ya: pasa delante de las que se adelantan. */
  isUrgent?: (() => boolean) | undefined;
}

interface OnTurn extends Pick<ReadOptions, "isUrgent"> {
  /** Le tocó una conexión. */
  onStart?: (() => void) | undefined;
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
  {
    fetch,
    stallMs = descargaStallMs,
    retryMs = segmentRetryMs,
    // Las comparten todas sus listas: el video y el audio salen del mismo Servidor.
    conexiones = createConexiones(),
  }: HlsOptions & { conexiones?: Conexiones },
) {
  const { cookie: _, ...withoutCookie } = enlace.headers;
  const { origin } = new URL(enlace.url);

  /** La pide cuando le toca una conexión. Si falla habiendo otras, desde ahora habrá menos. */
  async function requestOnce(
    part: Pick<Part, "url" | "range">,
    maxBytes: number,
    { isUrgent, onStart }: OnTurn = {},
  ) {
    const conexion = await conexiones.wait(signal, isUrgent);
    onStart?.();
    try {
      const answer = await requestNow(part, maxBytes);
      conexiones.arrived();
      return answer;
    } catch (error) {
      if (error instanceof TransientEnlaceError) conexion.giveUp(error.isRefusal);
      else if (error instanceof UnusableEnlaceError && error.isGone) conexion.giveUp(true);
      throw error;
    } finally {
      conexion.release();
    }
  }

  async function requestNow({ url, range }: Pick<Part, "url" | "range">, maxBytes: number) {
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
      if (!range && (announcedSize(response.headers) ?? 0) > maxBytes) {
        throw new UnusableEnlaceError("Un trozo es enorme");
      }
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
  function requesterOf(part: Part, { maxBytes = maxSegmentBytes, isUrgent }: ReadOptions) {
    let damaged: Buffer | null = null;
    let count = 0;
    return async (onStart?: () => void) => {
      const { bytes } = await requestOnce(part, maxBytes, { isUrgent, onStart });
      if (part.kind !== "segment") return bytes;
      const segment = inspectSegment(bytes);
      if (segment.state === "whole") return segment.bytes;
      // Si vuelve a llegar igual, es como lo tiene el Servidor.
      const isFinal = damaged?.equals(bytes) || ++count === maxSegmentDamaged;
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
        if (error instanceof UnusableEnlaceError || attempt === maxSegmentRetries) throw error;
        await sleep(retryMs * 2 ** attempt, undefined, { signal });
      }
    }
  }

  /**
   * Lo mismo, con paciencia. El tiempo sin internet, o en espera de una conexión libre, no es culpa del
   * Servidor, y no cuenta.
   */
  async function requestPatiently<T>(
    requestIt: (onStart: () => void) => Promise<T>,
    { limitMs, waitForInternet }: Patience,
  ) {
    let onlineMs = 0;
    for (let attempt = 0, isFirst = true; ; attempt++, isFirst = false) {
      let startedAt = performance.now();
      try {
        return await requestIt(() => {
          startedAt = performance.now();
        });
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof UnusableEnlaceError) {
          if (isFirst || !error.isGone) throw error;
          throw new TransientEnlaceError("El enlace caducó durante una pausa", { cause: error });
        }
        if (await waitForInternet()) {
          // Las que fallaron no fueron por ser muchas.
          conexiones.reset();
          attempt = -1;
          continue;
        }
        await sleep(Math.min(retryMs * 2 ** attempt, maxSegmentRetryMs), undefined, { signal });
        onlineMs += performance.now() - startedAt;
        if (onlineMs >= limitMs) throw error;
      }
    }
  }

  async function readList(url: string) {
    const { bytes, url: finalUrl } = await request(() =>
      requestOnce({ url, range: null }, maxHlsListBytes),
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
    readPart(part: Part, options: ReadOptions = {}) {
      const { patience } = options;
      const requestIt = requesterOf(part, options);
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

interface ServeOptions {
  /** Avisa de la primera parte que no se consigue. */
  onFailed(error: unknown): void;
  patience?: Patience;
  /** Cuántas partes se bajan antes de que las pidan. Sin más, ninguna. */
  ahead?: number;
}

/** Una parte que ya se pidió al Servidor, y todavía no se entregó. */
interface Asked {
  bytes: Promise<Buffer>;
  isAhead: boolean;
  /** Ya la espera ffmpeg. */
  isUrgent: boolean;
}

/**
 * Sirve una lista en esta PC, para ffmpeg. Lo pide en orden, y cada respuesta es solo la suya: que otra
 * parte llegue antes no cambia el video.
 */
export function serveList(
  relevo: Relevo,
  client: HlsClient,
  list: MediaList,
  { onFailed, patience, ahead = 0 }: ServeOptions,
): ServedList {
  const delivered = new Set<number>();
  const firstSegment = list.parts.findIndex(({ kind }) => kind !== "other");
  const asked = new Map<number, Asked>();
  let canGoAhead = ahead > 0;

  function ask(part: Part, index: number, isAhead: boolean) {
    const one = { isAhead, isUrgent: !isAhead };
    const bytes = client.readPart(part, {
      ...{ patience, isUrgent: () => one.isUrgent },
      ...(isAhead && { maxBytes: maxAheadSegmentBytes }),
    });
    // Si falla, se dirá cuando la pidan.
    bytes.catch(() => {});
    const added: Asked = Object.assign(one, { bytes });
    asked.set(index, added);
    return added;
  }

  /** Adelanta las que van detrás de esa. */
  function goAhead(index: number) {
    if (!canGoAhead) return;
    for (const [offset, part] of list.parts.slice(index + 1, index + 1 + ahead).entries()) {
      const next = index + 1 + offset;
      if (!asked.has(next)) ask(part, next, true);
    }
  }

  async function take(part: Part, index: number) {
    const one = asked.get(index) ?? ask(part, index, false);
    one.isUrgent = true;
    // Las de antes que nadie pidió ya no hacen falta.
    for (const key of asked.keys()) if (key <= index) asked.delete(key);
    goAhead(index);
    try {
      return await one.bytes;
    } catch (error) {
      if (!one.isAhead || !(error instanceof UnusableEnlaceError)) throw error;
      // Pudo ser por adelantarla: porque pesa mucho, o porque el Servidor no admite varias a la vez.
      canGoAhead = false;
      await Promise.allSettled([...asked.values()].map(({ bytes }) => bytes));
      return client.readPart(part, { patience });
    }
  }

  const urls = list.parts.map((part, index) =>
    relevo.serve(async (_request, response) => {
      try {
        const bytes = await take(part, index);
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
      const bytes = client.readPart(part);
      asked.set(firstSegment, { bytes, isAhead: false, isUrgent: true });
      await bytes;
    },
    isComplete: () =>
      list.parts.every(({ kind }, index) => kind === "other" || delivered.has(index)),
  };
}

const tsPacket = 188;
const tsSync = 0x47;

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
  const last = Math.min(maxDisguiseBytes, bytes.length - tsPacket);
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
