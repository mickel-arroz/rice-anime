import {
  descargaStallMs,
  segmentRetryMs,
  tramosSaveMs,
  tramoBytes as usualTramoBytes,
  videoBlockBytes,
  videoSignatureBytes,
} from "@rice-anime/shared";
import type { LeftPartial, PartialFile } from "../file-guard.ts";
import { type Conexiones, createConexiones, createCupo } from "./conexiones.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import { readMp4 } from "./mp4.ts";
import type { Parcial } from "./parciales.ts";
import {
  announcedSize,
  openConnection,
  readInBlocks,
  statusError,
  TransientEnlaceError,
  UnusableEnlaceError,
} from "./servidor-http.ts";
import { createTramos, type Tramo } from "./tramos.ts";
import {
  bringInTramos,
  type Connect,
  type Incoming,
  OtherVideoError,
  openTramo,
  RangeIgnoredError,
  readAtLeast,
  type StartedInTramos,
  validatorsOf,
} from "./transporte-tramos.ts";

/** Lo que distingue a un video de otro, si el Servidor deja seguirlo cuando se corta. */
export type VideoIdentity = Omit<
  Parcial,
  "sitio" | "servidor" | "playerUrl" | "isExhausted" | "tramos" | "completo"
>;

/** Un video a medias en el disco. */
export interface LeftVideo extends VideoIdentity, Pick<LeftPartial, "read" | "open"> {
  /** Lo que ya se bajó de él: al menos uno. */
  tramos: readonly Tramo[];
}

export interface TransportOptions {
  signal: AbortSignal;
  /**
   * Da el archivo parcial donde escribir, vacío. Se pide cuando ya se sabe que el enlace es un video, y
   * no antes: así un enlace que no sirve no deja nada en el disco. Con `identity`, si se corta se podrá
   * seguir.
   */
  openFile(totalBytes: number | null, identity?: VideoIdentity): Promise<PartialFile>;
  onProgress(receivedBytes: number, totalBytes: number | null): void;
  /** Eso ya está en el disco, y no se pierde: es desde donde se podrá seguir. */
  onSaved(tramos: readonly Tramo[]): void;
  /** Si no hay internet, lo dice y espera a que vuelva o a que se detenga `signal`. Devuelve si hizo falta. */
  waitForInternet(signal: AbortSignal): Promise<boolean>;
  /** Las que se pueden abrir a la vez con ese Servidor. */
  conexiones: Conexiones;
  /** Lo que quedó a medias de este Servidor. Quien no sepa seguirlo empieza de cero. */
  left?: LeftVideo | null;
}

export interface Transported {
  /** Ya completo, a falta de su nombre. */
  file: PartialFile;
  sizeBytes: number;
  extension: string;
}

/** Baja un Enlace directo a un archivo parcial. Hay uno por cada tipo de enlace. */
export type Transport = (enlace: EnlaceDirecto, options: TransportOptions) => Promise<Transported>;

interface FileTransportOptions {
  fetch: typeof fetch;
  /** Cuánto puede pasar sin que llegue nada. */
  stallMs?: number;
  /** Lo que se espera a quedarse con una sola conexión cuando fallan todas. */
  retryMs?: number;
  /** Lo que pide cada conexión de una vez. */
  tramoBytes?: number;
  /** Cada cuánto se guarda qué tramos ya están en el disco. */
  saveMs?: number;
}

/** El primer trozo de un video, y dónde va. */
interface Started extends Incoming {
  file: PartialFile;
  extension: string;
  totalBytes: number | null;
}

/** Baja por HTTP un archivo de video entero, o lo que falte de uno que quedó a medias. */
export const createFileTransport =
  ({
    fetch,
    stallMs = descargaStallMs,
    retryMs = segmentRetryMs,
    tramoBytes = usualTramoBytes,
    saveMs = tramosSaveMs,
  }: FileTransportOptions): Transport =>
  async ({ url, headers }, options) => {
    const { signal, left } = options;
    async function bring(
      from: LeftVideo | null,
      conexiones = options.conexiones,
    ): Promise<Transported> {
      // Al terminar, bien o mal, no queda ninguna conexión abierta.
      const ended = new AbortController();
      const stopped = AbortSignal.any([signal, ended.signal]);
      const connect: Connect = (more) =>
        openConnection(fetch, url, {
          headers: { ...headers, ...more },
          signal: stopped,
          stallMs,
        });
      try {
        const started =
          (from && (await resume(from, connect, tramoBytes))) ??
          (await start(options, connect, tramoBytes));
        if (!isInTramos(started)) return await bringWhole(started, options);
        const more = {
          connect,
          conexiones,
          stopped,
          stop: () => ended.abort(),
          retryMs,
          tramoBytes,
          saveMs,
        };
        return await bringInTramos(started, { ...options, ...more });
      } finally {
        ended.abort();
      }
    }
    try {
      return await bring(left ?? null);
    } catch (error) {
      const isRangeIgnored = error instanceof RangeIgnoredError;
      if (!isRangeIgnored && !(error instanceof OtherVideoError)) throw error;
      console.warn(`Se empieza de cero: ${error.message}`);
      // A quien no da los trozos que se le piden, se le pide entero.
      return bring(null, isRangeIgnored ? createConexiones(createCupo(1)) : undefined);
    }
  };

const isInTramos = (started: Started | StartedInTramos): started is StartedInTramos =>
  "tramos" in started;

/** Empieza de cero. */
async function start(
  { openFile }: Pick<TransportOptions, "openFile">,
  connect: Connect,
  tramoBytes: number,
): Promise<Started | StartedInTramos> {
  const connection = await connect();
  try {
    const { response } = connection;
    if (!response.ok) throw statusError(response.status);
    const first = await readAtLeast(connection, videoSignatureBytes);
    const extension = videoExtension(first);
    if (!extension) throw new UnusableEnlaceError("Lo que llegó no es un video");
    const totalBytes = announcedSize(response.headers);
    if (totalBytes === null || response.headers.get("accept-ranges") !== "bytes") {
      return { connection, first, extension, totalBytes, file: await openFile(totalBytes) };
    }
    const identity = { totalBytes, extension, ...validatorsOf(response.headers) };
    const tramos = createTramos(totalBytes);
    const tramo = tramos.take(tramoBytes) ?? { start: 0, end: 0 };
    const file = await openFile(totalBytes, identity);
    const leftEnds = new Map<number, Tramo>();
    return { connection, first, file, identity, tramos, tramo, leftEnds };
  } catch (error) {
    connection.close();
    throw error;
  }
}

/** Sigue donde se quedó, o devuelve `null` si lo que ofrece el Servidor no es ese mismo video. */
async function resume(
  left: LeftVideo,
  connect: Connect,
  tramoBytes: number,
): Promise<StartedInTramos | null> {
  const { totalBytes, extension, etag, lastModified } = left;
  const identity = { totalBytes, extension, etag, lastModified };
  const leftEnds = new Map(left.tramos.map((tramo) => [tramo.end, tramo]));
  const tramos = createTramos(totalBytes, left.tramos);
  // Por el último: si llega al final del video no tiene nada detrás, y nadie más lo comprobaría.
  const end = left.tramos.at(-1)?.end ?? 0;
  const tramo = tramos.take(tramoBytes, end) ?? { start: end, end };
  let incoming: Incoming;
  try {
    incoming = await openTramo(tramo, { connect, identity, leftEnds, read: left.read });
  } catch (error) {
    // Con un fallo pasajero, lo que ya bajó no se toca: después puede seguir.
    const isOther =
      error instanceof RangeIgnoredError ||
      error instanceof OtherVideoError ||
      error instanceof UnusableEnlaceError;
    if (isOther) return null;
    throw error;
  }
  try {
    const file = await left.open();
    return { ...incoming, file, identity, tramos, tramo, leftEnds };
  } catch (error) {
    incoming.connection.close();
    throw error;
  }
}

/** Lo baja todo seguido: no se sabe cuánto pesa, o el Servidor no admite rangos. */
async function bringWhole(
  { connection, file, totalBytes, extension, first }: Started,
  { onProgress }: TransportOptions,
): Promise<Transported> {
  let sizeBytes = 0;
  try {
    const readBlock = readInBlocks(connection, first);
    for (let block = await readBlock(videoBlockBytes); block; ) {
      await file.write(block, sizeBytes);
      sizeBytes += block.length;
      onProgress(sizeBytes, totalBytes);
      block = await readBlock(videoBlockBytes);
    }
    if (totalBytes !== null && sizeBytes < totalBytes) {
      throw new TransientEnlaceError(`Llegaron ${sizeBytes} de ${totalBytes} bytes`);
    }
    // Sin saber cuánto pesa, un corte parece el final.
    if (totalBytes === null && extension === "mp4") {
      const { isWhole } = await readMp4(file.read, sizeBytes);
      if (!isWhole) throw new TransientEnlaceError("El video llegó cortado");
    }
    return { file, sizeBytes, extension };
  } catch (error) {
    await file.close().catch(() => {});
    throw error;
  } finally {
    connection.close();
  }
}

/**
 * La extensión de un video, por sus primeros bytes, o `null` si no lo es. El tipo y el nombre que dice
 * el Servidor no sirven: hay páginas HTML que terminan en ".mp4".
 */
function videoExtension(start: Uint8Array) {
  const text = Buffer.from(start).toString("latin1");
  if (text.slice(4, 8) === "ftyp") return "mp4";
  if (!text.startsWith("\x1a\x45\xdf\xa3")) return null;
  return text.includes("webm") ? "webm" : "mkv";
}
