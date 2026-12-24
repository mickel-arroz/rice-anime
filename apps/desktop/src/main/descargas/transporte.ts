import type { PartialFile } from "../file-guard.ts";
import type { EnlaceDirecto } from "./enlaces.ts";

export interface TransportOptions {
  signal: AbortSignal;
  /**
   * Da el archivo parcial donde escribir. Se pide cuando ya se sabe que el enlace es un video, y no
   * antes: así un enlace que no sirve no deja nada en el disco.
   */
  openFile(totalBytes: number | null): Promise<PartialFile>;
  onProgress(receivedBytes: number, totalBytes: number | null): void;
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

/** Baja por HTTP un archivo de video entero. */
export const createFileTransport =
  ({ fetch, stallMs = 30_000 }: FileTransportOptions): Transport =>
  async ({ url, headers }, { signal, openFile, onProgress }) => {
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
    /** El siguiente trozo, o `null` si ya llegó todo. */
    const read = async () => {
      timer.refresh();
      try {
        return (await reader?.read())?.value ?? null;
      } catch (error) {
        signal.throwIfAborted();
        throw new ConnectionLostError("Se cortó la conexión", { cause: error });
      }
    };

    let file: PartialFile | undefined;
    try {
      if (!response.ok) throw new UnusableEnlaceError(`Respondió ${response.status}`);
      let start = new Uint8Array();
      while (start.length < signatureLength) {
        const chunk = await read();
        if (!chunk) break;
        start = Buffer.concat([start, chunk]);
      }
      const extension = videoExtension(start);
      if (!extension) throw new UnusableEnlaceError("Lo que llegó no es un video");

      const totalBytes = announcedSize(response.headers);
      file = await openFile(totalBytes);
      let sizeBytes = 0;
      for (let chunk: Uint8Array | null = start; chunk; chunk = await read()) {
        await file.write(chunk);
        sizeBytes += chunk.length;
        onProgress(sizeBytes, totalBytes);
      }
      if (totalBytes !== null && sizeBytes < totalBytes) {
        throw new ConnectionLostError(`Llegaron ${sizeBytes} de ${totalBytes} bytes`);
      }
      return { file, sizeBytes, extension };
    } catch (error) {
      await file?.close().catch(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
      // Si no se leyó entero, corta la descarga.
      reader?.cancel().catch(() => {});
    }
  };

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
