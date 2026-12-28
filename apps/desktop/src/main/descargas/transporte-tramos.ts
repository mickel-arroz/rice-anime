import { setTimeout as sleep } from "node:timers/promises";
import { resumeOverlapBytes } from "@rice-anime/shared";
import type { PartialFile } from "../file-guard.ts";
import type { Conexion, Conexiones } from "./conexiones.ts";
import {
  type Connection,
  statusError,
  TransientEnlaceError,
  UnusableEnlaceError,
} from "./servidor-http.ts";
import type { Tramo, Tramos } from "./tramos.ts";
import type { Transported, TransportOptions, VideoIdentity } from "./transporte.ts";

export type Connect = (headers?: Record<string, string>) => Promise<Connection>;

/** Un video que está llegando, sin escribir todavía nada de él. */
export interface Incoming {
  connection: Connection;
  /** Lo que ya se leyó. */
  first: Uint8Array;
}

/** Uno del que se pueden pedir trozos. */
export interface StartedInTramos extends Incoming {
  file: PartialFile;
  identity: VideoIdentity;
  tramos: Tramos;
  /** El que trae `connection`. */
  tramo: Tramo;
  /** Dónde terminaba lo que ya había en el disco. */
  leftEnds: ReadonlyMap<number, Tramo>;
}

/** Lo que respondió el Servidor a un rango no es ese trozo de ese video: no se escribe. */
export class RangeIgnoredError extends Error {
  override name = "RangeIgnoredError";
}

/** Lo que hay en el disco no es de ese video, o se estropeó. */
export class OtherVideoError extends Error {
  override name = "OtherVideoError";
}

interface BringOptions extends Pick<TransportOptions, "onProgress" | "onSaved"> {
  connect: Connect;
  conexiones: Conexiones;
  /** Se detiene todo: lo pidió alguien, o esto ya terminó. */
  stopped: AbortSignal;
  stop(): void;
  retryMs: number;
  tramoBytes: number;
  saveMs: number;
}

/**
 * Lo baja por tramos, con varias conexiones. Cada uno se escribe en su sitio, y solo cuenta como bajado lo
 * que ya se escribió. Si el Servidor falla en una conexión habiendo otras, sigue con menos; con una sola,
 * falla.
 */
export async function bringInTramos(
  { file, identity, tramos, leftEnds, ...started }: StartedInTramos,
  { onProgress, onSaved, ...options }: BringOptions,
): Promise<Transported> {
  const { connect, conexiones, stopped, stop, retryMs, tramoBytes } = options;
  const { totalBytes, extension } = identity;

  /** Lo anota cuando seguro que está en el disco: al revés, un apagón dejaría anotado un hueco. */
  async function save() {
    const written = tramos.getWritten();
    await file.sync();
    onSaved(written);
  }
  let saving: Promise<void> | null = null;
  let savedAt = performance.now();
  function saveSometimes() {
    if (saving || performance.now() - savedAt < options.saveMs) return;
    saving = save()
      // Si el disco falla, lo dirá la siguiente escritura.
      .catch((error) => console.error("No se pudo asegurar lo que ya bajó:", error))
      .finally(() => {
        saving = null;
        savedAt = performance.now();
      });
  }

  /** Escribe un tramo según llega. Si la conexión trae más, y nadie se encarga de eso, sigue. */
  async function receive({ connection, first }: Incoming, tramo: Tramo) {
    // La primera se pidió sin rango: trae el video entero.
    const hasMore = tramo.end < totalBytes && connection.response.status === 200;
    const isPending = () =>
      tramo.start < tramo.end || (hasMore && tramos.extend(tramo, tramoBytes));
    for (let chunk = first; isPending(); ) {
      if (chunk.length === 0) {
        const next = await connection.read();
        if (!next) throw new TransientEnlaceError(`Faltaron ${tramo.end - tramo.start} bytes`);
        chunk = next;
        continue;
      }
      const part = chunk.subarray(0, tramo.end - tramo.start);
      await file.write(part, tramo.start);
      tramos.wrote(tramo, part.length);
      if (conexiones.arrived()) risen.resolve();
      onProgress(tramos.receivedBytes(), totalBytes);
      saveSometimes();
      chunk = chunk.subarray(part.length);
    }
    // Si se lee hasta el final, y no se corta, sirve para el tramo siguiente.
    if (!hasMore) await connection.read().catch(() => null);
  }

  const running = new Set<Promise<void>>();
  /** Cabe otra conexión, sin que haya terminado ninguna. */
  let risen = Promise.withResolvers<void>();
  let hasFailed = false;
  /** Se encarga de un tramo. Solo falla si no se puede seguir. */
  async function bring(conexion: Conexion, tramo: Tramo, opened?: Incoming) {
    let incoming = opened;
    try {
      incoming ??= await openTramo(tramo, { connect, identity, leftEnds, read: file.read });
      await receive(incoming, tramo);
    } catch (error) {
      const isCut = error instanceof TransientEnlaceError && !error.isRefusal;
      const isOfServidor =
        error instanceof TransientEnlaceError ||
        error instanceof UnusableEnlaceError ||
        error instanceof RangeIgnoredError;
      if (stopped.aborted || !isOfServidor) throw error;
      if (!conexion.giveUp(!isCut)) {
        // Ya dio una parte del video: el enlace servía, y otro del mismo Servidor puede valer.
        throw error instanceof UnusableEnlaceError
          ? new TransientEnlaceError("El enlace caducó a la mitad", { cause: error })
          : error;
      }
      hasFailed = true;
      console.warn(`Una conexión menos: ${error.message}`);
    } finally {
      incoming?.connection.close();
      tramos.release(tramo);
      conexion.release();
    }
  }
  function run(...args: Parameters<typeof bring>) {
    const one = bring(...args).finally(() => running.delete(one));
    running.add(one);
  }
  /** Pone a trabajar las conexiones que quepan, si queda algo de lo que encargarse. */
  function bringMore() {
    while (true) {
      const tramo = tramos.take(tramoBytes);
      const conexion = tramo && conexiones.take();
      if (conexion) run(conexion, tramo);
      else return tramo && tramos.release(tramo);
    }
  }

  try {
    await file.reserve(totalBytes);
    // Lo que dejó la versión anterior se deduce de su tamaño, que acaba de cambiar.
    if (leftEnds.size > 0) await save();
    const first = conexiones.take();
    if (first) run(first, started.tramo, started);
    for (bringMore(); running.size > 0; bringMore()) {
      await Promise.race([...running, risen.promise]);
      risen = Promise.withResolvers();
      // Fallaron todas: antes de seguir con una sola, un respiro.
      const hasStopped = running.size === 0 && hasFailed && !tramos.isWhole();
      if (hasStopped) await sleep(retryMs, undefined, { signal: stopped });
    }
    // Con su tamaño reservado, el archivo ya pesa lo que debe aunque le falte algo.
    if (!tramos.isWhole()) throw new Error("Quedaron huecos en el video");
    await saving;
    await save();
    return { file, sizeBytes: totalBytes, extension };
  } catch (error) {
    stop();
    started.connection.close();
    await Promise.allSettled(running);
    await saving;
    await save().catch(() => {});
    await file.close().catch(() => {});
    throw error;
  }
}

/** Pide un tramo, y comprueba que lo que llega sea de ese video. */
export async function openTramo(
  { start, end }: Tramo,
  {
    connect,
    identity,
    leftEnds,
    read,
  }: Pick<StartedInTramos, "identity" | "leftEnds"> &
    Pick<PartialFile, "read"> & { connect: Connect },
): Promise<Incoming> {
  const { totalBytes } = identity;
  // Si va detrás de algo que ya estaba en el disco, se repite el final de eso: tiene que ser igual.
  const before = leftEnds.get(start);
  const overlap = before ? Math.min(before.end - before.start, resumeOverlapBytes) : 0;
  const from = start - overlap;
  const connection = await connect({
    range: `bytes=${from}-${end === totalBytes ? "" : end - 1}`,
  });
  try {
    const { response } = connection;
    if (!response.ok) throw statusError(response.status);
    if (!isSameVideo(response, identity, { start: from, end })) {
      throw new RangeIgnoredError("El Servidor no dio ese trozo del video");
    }
    const first = await readAtLeast(connection, overlap);
    if (first.length < overlap) throw new TransientEnlaceError("Se cortó al comprobar el video");
    if (Buffer.compare(first.subarray(0, overlap), await read(from, overlap)) !== 0) {
      throw new OtherVideoError("Lo que hay a medias no es de este video");
    }
    return { connection, first: first.subarray(overlap) };
  } catch (error) {
    connection.close();
    throw error;
  }
}

/** ¿Responde con ese trozo, y del mismo video? */
function isSameVideo(
  { status, headers }: Response,
  { totalBytes, ...before }: VideoIdentity,
  { start, end }: Tramo,
) {
  const { etag, lastModified } = validatorsOf(headers);
  const isSame = (now: string | null, before: string | null) =>
    now === null || before === null || now === before;
  return (
    status === 206 &&
    headers.get("content-range") === `bytes ${start}-${end - 1}/${totalBytes}` &&
    isSame(etag, before.etag) &&
    isSame(lastModified, before.lastModified)
  );
}

/** El comienzo de lo que llega: al menos eso, o todo si es menos. */
export async function readAtLeast(connection: Connection, length: number) {
  const chunks: Uint8Array[] = [];
  for (let received = 0; received < length; ) {
    const chunk = await connection.read();
    if (!chunk) break;
    chunks.push(chunk);
    received += chunk.length;
  }
  return Buffer.concat(chunks);
}

export const validatorsOf = (headers: Headers) => ({
  etag: headers.get("etag"),
  lastModified: headers.get("last-modified"),
});
