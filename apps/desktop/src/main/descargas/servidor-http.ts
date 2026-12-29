import { videoBlockMs } from "@rice-anime/shared";

/** El enlace no es el video del Episodio, o el Servidor no lo entrega: hay que buscar otro. */
export class UnusableEnlaceError extends Error {
  override name = "UnusableEnlaceError";
  /** El Servidor ya no lo entrega. Otro enlace suyo puede valer: caducan. */
  readonly isGone: boolean;

  constructor(message: string, options: { cause?: unknown; isGone?: boolean } = {}) {
    super(message, options);
    this.isGone = options.isGone ?? false;
  }
}

/**
 * El Servidor de video falló, pero puede ser solo por ahora: la red, un corte a la mitad, un Servidor
 * ocupado o uno que tardó demasiado. No dice nada del enlace.
 */
export class TransientEnlaceError extends Error {
  override name = "TransientEnlaceError";
  /** Su sitio no existe. Con internet, esperar no lo arregla. */
  readonly isHostMissing: boolean;
  /** Su página cargó y no dio ningún video a tiempo: puede ser lento, o no tenerlo. */
  readonly isSilent: boolean;
  /** Respondió que ahora no: no es un corte. */
  readonly isRefusal: boolean;

  constructor(
    message: string,
    options: {
      cause?: unknown;
      isHostMissing?: boolean;
      isSilent?: boolean;
      isRefusal?: boolean;
    } = {},
  ) {
    super(message, options);
    this.isHostMissing = options.isHostMissing ?? false;
    this.isSilent = options.isSilent ?? false;
    this.isRefusal = options.isRefusal ?? false;
  }
}

/** Se bajó entero y a una pista le falta un trozo. Pudo ser esta PC, o que el Servidor lo tenga así. */
export class DefectiveVideoError extends TransientEnlaceError {
  override name = "DefectiveVideoError";
}

/** Lo que pesa lo que llega, o `null` si no se sabe. */
export function announcedSize(headers: Headers) {
  const length = headers.get("content-length");
  return length && !headers.get("content-encoding") ? Number(length) : null;
}

/** Lo que significa una respuesta que no trae lo que se pidió. */
export const statusError = (status: number) =>
  isTransientStatus(status)
    ? new TransientEnlaceError(`Respondió ${status}`, { isRefusal: true })
    : new UnusableEnlaceError(`Respondió ${status}`, { isGone: true });

export const isTransientStatus = (status: number) =>
  status >= 500 || status === 408 || status === 429;

/** Un fallo de `fetch`, que no llegó a dar una respuesta. */
export const fetchError = (error: unknown) => {
  const { cause } = error as { cause?: { code?: unknown } };
  return new TransientEnlaceError("El Servidor de video no responde", {
    cause: error,
    isHostMissing: cause?.code === "ENOTFOUND",
  });
};

/** Corta lo que se pide a un Servidor si pasa ese tiempo sin que llegue nada. */
function createStallLimit(signal: AbortSignal, stallMs: number) {
  const stalled = new AbortController();
  const timer = setTimeout(() => stalled.abort(new Error("Dejó de llegar el video")), stallMs);
  return {
    signal: AbortSignal.any([signal, stalled.signal]),
    /** Llegó algo. */
    refresh: () => void timer.refresh(),
    stop: () => clearTimeout(timer),
  };
}

/**
 * Lee lo que llega en trozos más grandes, empezando por lo que ya se leyó: el siguiente, de hasta `maxBytes`, o
 * `null` si ya llegó todo. Lo que llegó no espera más de `videoBlockMs`, y si la conexión falla se da antes.
 */
export function readInBlocks({ read }: Connection, first: Uint8Array) {
  let rest = first;
  /** Lo que se pidió y todavía no se usó. Si falló, lo dice la siguiente lectura. */
  let pending: Promise<Uint8Array | null> | null = null;

  return async (maxBytes: number): Promise<Uint8Array | null> => {
    const chunks: Uint8Array[] = [];
    const late = Promise.withResolvers<null>();
    let timer: NodeJS.Timeout | undefined;
    try {
      for (let missing = maxBytes; missing > 0; ) {
        if (rest.length === 0) {
          pending ??= read();
          const hasSome = chunks.length > 0;
          const next = await (hasSome
            ? Promise.race([pending.catch(() => null), late.promise])
            : pending);
          if (!next) break;
          pending = null;
          rest = next;
        }
        const part = rest.subarray(0, missing);
        rest = rest.subarray(part.length);
        missing -= part.length;
        if (part.length > 0) chunks.push(part);
        if (chunks.length > 0) timer ??= setTimeout(late.resolve, videoBlockMs, null);
      }
    } finally {
      clearTimeout(timer);
    }
    const [only] = chunks;
    return chunks.length > 1 ? Buffer.concat(chunks) : (only ?? null);
  };
}

/** Una respuesta que va llegando. */
export interface Connection {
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

/** Pide algo a un Servidor de video. Falla si no responde. */
export async function openConnection(
  fetch: typeof globalThis.fetch,
  url: string,
  { headers, signal, stallMs }: ConnectionOptions,
): Promise<Connection> {
  const limit = createStallLimit(signal, stallMs);
  const response = await fetch(url, {
    // Comprimido, su tamaño no sería el que anuncia el Servidor.
    headers: { ...headers, "accept-encoding": "identity" },
    signal: limit.signal,
  }).catch((error) => {
    limit.stop();
    signal.throwIfAborted();
    throw fetchError(error);
  });
  const reader = response.body?.getReader();
  return {
    response,
    async read() {
      limit.refresh();
      try {
        return (await reader?.read())?.value ?? null;
      } catch (error) {
        signal.throwIfAborted();
        throw new TransientEnlaceError("Se cortó la conexión", { cause: error });
      }
    },
    close() {
      limit.stop();
      reader?.cancel().catch(() => {});
    },
  };
}
