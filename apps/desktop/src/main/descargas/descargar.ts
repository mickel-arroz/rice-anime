import type { DescargaReason } from "@rice-anime/shared";
import type { DescargaStage, EpisodioDescarga, Resolution } from "../../shared/descargas.ts";
import type { JkanimeReading } from "../../shared/jkanime.ts";
import { DiskError, type DiskFile, type Root } from "../file-guard.ts";
import type { Servidor } from "../jkanime/reader.ts";
import type { Measure } from "./calidad.ts";
import type { Carpetas } from "./carpetas.ts";
import {
  type EnlaceDirecto,
  type FoundEnlace,
  PlayerLostError,
  type ResolveEnlaces,
  searchEnlaces,
} from "./enlaces.ts";
import { episodioFileName, isEpisodioFile } from "./nombres.ts";
import { ConnectionLostError, type Transport, UnusableEnlaceError } from "./transporte.ts";

export type FailureReason = Exclude<DescargaReason, "already-on-disk">;

export type DescargaOutcome =
  | {
      status: "completed";
      path: string;
      sizeBytes: number;
      /** `null` si ya estaba en el disco. */
      videoServer: string | null;
      /** Las medidas del video, si se bajó y se pudieron saber. */
      resolution: Resolution | null;
    }
  | { status: "failed"; reason: FailureReason }
  /** No es culpa de este Episodio, y al siguiente le pasaría lo mismo: la cola tiene que esperar. */
  | { status: "waiting" }
  | { status: "cancelled" };

export interface DescargarOptions {
  signal: AbortSignal;
  onStage(stage: DescargaStage): void;
}

/** Hace una Descarga de principio a fin. Nunca rechaza. */
export type Descargar = (
  episodio: EpisodioDescarga,
  options: DescargarOptions,
) => Promise<DescargaOutcome>;

interface DescargarDependencies {
  /** La Carpeta raíz, recién comprobada, o `null` si no está. */
  openRoot(): Promise<Root | null>;
  carpetas: Carpetas;
  readServidores(
    episodio: Pick<EpisodioDescarga, "slug" | "number">,
    signal: AbortSignal,
  ): Promise<JkanimeReading<Servidor[]>>;
  resolve: ResolveEnlaces;
  measure: Measure;
  /** Cómo se baja cada tipo de enlace. Los de un tipo que no está no se usan. */
  transports: Partial<Record<EnlaceDirecto["kind"], Transport>>;
}

/** El reproductor puede enseñar antes un anuncio, que pesa muchísimo menos que el Episodio. */
const minSizeRatio = 0.1;

class DescargaError extends Error {
  override name = "DescargaError";
  readonly reason: FailureReason;

  constructor(reason: FailureReason) {
    super(reason);
    this.reason = reason;
  }
}

/** No se sabe si jkanime responde, o falta la Carpeta raíz. */
class WaitingError extends Error {
  override name = "WaitingError";
}

export function createDescargar(dependencies: DescargarDependencies): Descargar {
  const { openRoot, carpetas, readServidores, resolve, measure, transports } = dependencies;

  /** El video de ese Episodio, si ya está en la carpeta de su Anime. */
  async function findOnDisk(root: Root, episodio: EpisodioDescarga): Promise<DiskFile | undefined> {
    const folder = await carpetas.find(root, episodio);
    if (folder === null) return undefined;
    const files = await root.listFiles(folder);
    return files.find((file) => isEpisodioFile(file, episodio.number, episodio));
  }

  async function readPage(episodio: EpisodioDescarga, signal: AbortSignal) {
    const reading = await readServidores(episodio, signal);
    signal.throwIfAborted();
    if (reading.status === "read") return reading.value;
    if (reading.status === "changed") throw new DescargaError("jkanime-changed");
    throw new WaitingError("jkanime no responde");
  }

  /** Baja ese enlace al disco, con su nombre definitivo, y comprueba que quedó bien. */
  async function save(
    root: Root,
    episodio: EpisodioDescarga,
    { servidor, enlace }: FoundEnlace,
    { signal, onStage }: DescargarOptions,
  ) {
    const transport = transports[enlace.kind];
    if (!transport) throw new UnusableEnlaceError(`No se sabe bajar ${enlace.kind}`);
    const assertSize = (bytes: number) => {
      if (bytes < (servidor.sizeBytes ?? 0) * minSizeRatio) {
        throw new UnusableEnlaceError("Pesa muy poco para ser el Episodio");
      }
    };
    const name = episodioFileName(episodio.number);
    const { file, sizeBytes, extension } = await transport(enlace, {
      signal,
      openFile: async (totalBytes) => {
        if (totalBytes !== null) assertSize(totalBytes);
        if ((totalBytes ?? 0) > (root.freeBytes ?? Number.POSITIVE_INFINITY)) {
          throw new DiskError("no-space", root.path);
        }
        const folder =
          (await carpetas.find(root, episodio)) ?? (await carpetas.create(root, episodio));
        return root.openPartial(folder, `${name}.part`);
      },
      onProgress: (receivedBytes, totalBytes) =>
        onStage({ name: "downloading", receivedBytes, totalBytes, bytesPerSecond: null }),
    });

    onStage({ name: "verifying" });
    try {
      assertSize(sizeBytes);
      signal.throwIfAborted();
    } catch (error) {
      await file.close();
      throw error;
    }
    const saved = await file.finish(`${name}.${extension}`);
    if (saved.sizeBytes !== sizeBytes) throw new DescargaError("incomplete");
    return saved;
  }

  async function run(
    episodio: EpisodioDescarga,
    options: DescargarOptions,
  ): Promise<DescargaOutcome> {
    const { signal, onStage } = options;
    const root = await openRoot();
    if (!root) throw new WaitingError("No está la Carpeta raíz");
    const existing = await findOnDisk(root, episodio);
    if (existing) {
      const { path, sizeBytes } = existing;
      return { status: "completed", path, sizeBytes, videoServer: null, resolution: null };
    }

    const servidores = await readPage(episodio, signal);
    const search = searchEnlaces(servidores, {
      resolve: (group, stopped) => resolve(episodio, group, stopped),
      measure,
      canUse: ({ kind }) => transports[kind] !== undefined,
      signal,
      onTry: (position, total) => onStage({ name: "resolving", servidor: { position, total } }),
    });
    for (let found = await search.best(); found; found = await search.best()) {
      signal.throwIfAborted();
      try {
        const saved = await save(root, episodio, found, options);
        const { servidor, resolution } = found;
        return { status: "completed", ...saved, videoServer: servidor.name, resolution };
      } catch (error) {
        if (!(error instanceof UnusableEnlaceError)) throw error;
        // Sin el enlace, que puede llevar tokens.
        console.warn(`${found.servidor.name} no sirve: ${error.message}`);
      }
    }
    signal.throwIfAborted();
    throw new DescargaError("no-link");
  }

  return async (episodio, options) => {
    try {
      return await run(episodio, options);
    } catch (error) {
      if (options.signal.aborted) return { status: "cancelled" };
      const outcome = explain(error);
      console.error(`No se descargó ${episodio.slug}/${episodio.number}:`, error);
      if (outcome.status === "failed") {
        // Al desconectar un disco, el sistema puede dar cualquier error.
        const root = await openRoot().catch(() => null);
        if (!root) return { status: "waiting" };
      }
      return outcome;
    }
  };
}

/** Qué significa un fallo para la cola. */
function explain(error: unknown): DescargaOutcome {
  if (error instanceof WaitingError || error instanceof PlayerLostError) {
    return { status: "waiting" };
  }
  if (error instanceof DescargaError) return { status: "failed", reason: error.reason };
  if (error instanceof ConnectionLostError) return { status: "failed", reason: "network" };
  if (!(error instanceof DiskError)) return { status: "failed", reason: "unknown" };
  const { problem } = error;
  if (problem === "no-space" || problem === "missing") return { status: "waiting" };
  return { status: "failed", reason: problem };
}
