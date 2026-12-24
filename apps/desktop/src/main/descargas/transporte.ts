import type { LeftPartial, PartialFile } from "../file-guard.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import type { Parcial } from "./parciales.ts";

/** Lo que distingue a un video de otro, si el Servidor deja seguirlo cuando se corta. */
export type VideoIdentity = Omit<Parcial, "servidor" | "playerUrl">;

/** Un video a medias en el disco. */
export interface LeftVideo extends VideoIdentity, LeftPartial {}

export interface TransportOptions {
  signal: AbortSignal;
  /**
   * Da el archivo parcial donde escribir, vacío. Se pide cuando ya se sabe que el enlace es un video, y
   * no antes: así un enlace que no sirve no deja nada en el disco. Con `identity`, si se corta se podrá
   * seguir.
   */
  openFile(totalBytes: number | null, identity?: VideoIdentity): Promise<PartialFile>;
  onProgress(receivedBytes: number, totalBytes: number | null): void;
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

/** El enlace no es el video del Episodio, o el Servidor no lo entrega: hay que buscar otro. */
export class UnusableEnlaceError extends Error {
  override name = "UnusableEnlaceError";
}

/** La conexión se cortó con el video a medias. */
export class ConnectionLostError extends Error {
  override name = "ConnectionLostError";
}

interface FileTransportOptions {
  fetch: typeof fetch;
  /** Cuánto puede pasar sin que llegue nada. */
  stallMs?: number;
}

/** Lo que hace falta para reconocer un video por su comienzo. */
const signatureLength = 64;
/**
 * Al seguir un video se vuelve a pedir este final de lo que ya hay, y tiene que ser igual. Descarta
 * otro video del mismo tamaño, y lo que se perdió si se apagó la computadora.
 */
const overlapLength = 1024 ** 2;

/** Un video que está llegando: lo que falta por escribir, y dónde. */
interface Incoming {
  connection: Connection;
  file: PartialFile;
  /** Lo que ya está escrito. */
  sizeBytes: number;
  totalBytes: number | null;
  extension: string;
  /** Lo que ya se leyó, sin escribir. */
  first: Uint8Array;
}

/** Baja por HTTP un archivo de video entero, o lo que falte de uno que quedó a medias. */
export const createFileTransport =
  ({ fetch, stallMs = 30_000 }: FileTransportOptions): Transport =>
  async ({ url, headers }, { signal, openFile, onProgress, left }) => {
    const connect = (more?: Record<string, string>) =>
      openConnection(fetch, url, { headers: { ...headers, ...more }, signal, stallMs });
    const incoming = (left && (await resume(left, connect))) ?? (await start(openFile, connect));
    const { connection, file, totalBytes, extension } = incoming;
    let { sizeBytes } = incoming;
    try {
      for (let chunk: Uint8Array | null = incoming.first; chunk; chunk = await connection.read()) {
        await file.write(chunk);
        sizeBytes += chunk.length;
        onProgress(sizeBytes, totalBytes);
      }
      if (totalBytes !== null && sizeBytes < totalBytes) {
        throw new ConnectionLostError(`Llegaron ${sizeBytes} de ${totalBytes} bytes`);
      }
      return { file, sizeBytes, extension };
    } catch (error) {
      await file.close().catch(() => {});
      throw error;
    } finally {
      connection.close();
    }
  };

type Connect = (headers?: Record<string, string>) => Promise<Connection>;

/** Empieza de cero. */
async function start(openFile: TransportOptions["openFile"], connect: Connect): Promise<Incoming> {
  const connection = await connect();
  try {
    const { response } = connection;
    if (!response.ok) throw new UnusableEnlaceError(`Respondió ${response.status}`);
    const first = await readAtLeast(connection, signatureLength);
    const extension = videoExtension(first);
    if (!extension) throw new UnusableEnlaceError("Lo que llegó no es un video");
    const totalBytes = announcedSize(response.headers);
    const canResume = totalBytes !== null && response.headers.get("accept-ranges") === "bytes";
    const identity = canResume
      ? { totalBytes, extension, ...validatorsOf(response.headers) }
      : undefined;
    const file = await openFile(totalBytes, identity);
    return { connection, file, sizeBytes: 0, totalBytes, extension, first };
  } catch (error) {
    connection.close();
    throw error;
  }
}

/** Sigue donde se quedó, o devuelve `null` si lo que ofrece el Servidor no es ese mismo video. */
async function resume(left: LeftVideo, connect: Connect): Promise<Incoming | null> {
  const { sizeBytes, totalBytes, extension } = left;
  const overlap = Math.min(sizeBytes, overlapLength);
  const from = sizeBytes - overlap;
  const connection = await connect({ range: `bytes=${from}-` });
  let file: PartialFile | null = null;
  try {
    if (!isSameVideo(connection.response, left, from)) return null;
    const start = await readAtLeast(connection, overlap);
    const tail = await left.readTail(overlap);
    if (Buffer.compare(start.subarray(0, overlap), tail) !== 0) return null;
    file = await left.append();
    const first = start.subarray(overlap);
    return { connection, file, sizeBytes, totalBytes, extension, first };
  } finally {
    if (!file) connection.close();
  }
}

/** ¿Responde desde ese byte, y con el video que quedó a medias? */
function isSameVideo({ status, headers }: Response, left: LeftVideo, from: number) {
  const { etag, lastModified } = validatorsOf(headers);
  const isSame = (now: string | null, before: string | null) =>
    now === null || before === null || now === before;
  return (
    status === 206 &&
    headers.get("content-range") === `bytes ${from}-${left.totalBytes - 1}/${left.totalBytes}` &&
    isSame(etag, left.etag) &&
    isSame(lastModified, left.lastModified)
  );
}

interface Connection {
  response: Response;
  /** El siguiente trozo, o `null` si ya llegó todo. */
  read(): Promise<Uint8Array | null>;
  /** Si no se leyó entero, corta la descarga. */
  close(): void;
}

interface ConnectionOptions {
  headers: Record<string, string>;
  signal: AbortSignal;
  stallMs: number;
}

async function openConnection(
  fetch: typeof globalThis.fetch,
  url: string,
  { headers, signal, stallMs }: ConnectionOptions,
): Promise<Connection> {
  const stalled = new AbortController();
  const timer = setTimeout(() => stalled.abort(new Error("Dejó de llegar el video")), stallMs);
  const response = await fetch(url, {
    // Comprimido, su tamaño no sería el que anuncia el Servidor.
    headers: { ...headers, "accept-encoding": "identity" },
    signal: AbortSignal.any([signal, stalled.signal]),
  }).catch((error) => {
    clearTimeout(timer);
    signal.throwIfAborted();
    throw new UnusableEnlaceError("El Servidor de video no responde", { cause: error });
  });
  const reader = response.body?.getReader();
  return {
    response,
    async read() {
      timer.refresh();
      try {
        return (await reader?.read())?.value ?? null;
      } catch (error) {
        signal.throwIfAborted();
        throw new ConnectionLostError("Se cortó la conexión", { cause: error });
      }
    },
    close() {
      clearTimeout(timer);
      reader?.cancel().catch(() => {});
    },
  };
}

/** El comienzo de lo que llega: al menos eso, o todo si es menos. */
async function readAtLeast(connection: Connection, length: number) {
  const chunks: Uint8Array[] = [];
  for (let received = 0; received < length; ) {
    const chunk = await connection.read();
    if (!chunk) break;
    chunks.push(chunk);
    received += chunk.length;
  }
  return Buffer.concat(chunks);
}

const validatorsOf = (headers: Headers) => ({
  etag: headers.get("etag"),
  lastModified: headers.get("last-modified"),
});

function announcedSize(headers: Headers) {
  const length = headers.get("content-length");
  return length && !headers.get("content-encoding") ? Number(length) : null;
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
