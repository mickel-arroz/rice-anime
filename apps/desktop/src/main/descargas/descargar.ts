import { basename } from "node:path";
import type { CarpetaProblem } from "../../shared/ajustes.ts";
import type {
  DescargaStage,
  EpisodioDescarga,
  Fallo,
  FalloReason,
  Resolution,
  SavedVideo,
  WaitCause,
} from "../../shared/descargas.ts";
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
import { episodioFileName, episodioOfFile } from "./nombres.ts";
import { isServidorOf, type Parcial, type Parciales } from "./parciales.ts";
import {
  ConnectionLostError,
  type LeftVideo,
  type Transport,
  UnusableEnlaceError,
} from "./transporte.ts";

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
  | { status: "failed"; fallo: Fallo; videoServer: string | null }
  | Waiting
  /** Se perdió la ventana del reproductor: ni es un fallo, ni se sabe cuándo volver a probar. */
  | { status: "interrupted" }
  | { status: "cancelled" };

/** No es culpa de este Episodio, y al siguiente le pasaría lo mismo: la cola tiene que esperar. */
export interface Waiting {
  status: "waiting";
  cause: WaitCause;
  saved: SavedVideo | null;
  /** Lo que la sigue teniendo parada, o `null` si ya se puede probar otra vez. */
  recheck(): Promise<WaitCause | null>;
}

export interface DescargarOptions {
  signal: AbortSignal;
  onStage(stage: DescargaStage): void;
}

/** Un Episodio que toca bajar. */
export interface EpisodioEnCola extends EpisodioDescarga {
  /** Se pidió volver a descargarlo: se baja aunque ya esté en el disco. */
  isAgain: boolean;
}

/** Intenta una Descarga una vez, de principio a fin. Nunca rechaza. */
export type Descargar = (
  episodio: EpisodioEnCola,
  options: DescargarOptions,
) => Promise<DescargaOutcome>;

/** La Carpeta raíz, recién comprobada, o por qué no se puede usar. */
export type OpenedRoot =
  { ok: true; root: Root } | { ok: false; path: string | null; problem: CarpetaProblem };

export type OpenRoot = () => Promise<OpenedRoot>;

interface DescargarDependencies {
  openRoot: OpenRoot;
  carpetas: Carpetas;
  parciales: Parciales;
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
/** Lo que hay que tener libre para un video que no dice cuánto pesa. */
const usualBytes = 300 * 1024 ** 2;

class DescargaError extends Error {
  override name = "DescargaError";
  readonly reason: FalloReason;

  constructor(reason: FalloReason) {
    super(reason);
    this.reason = reason;
  }
}

/** Lo que se va sabiendo de un intento, para explicar cómo terminó. */
interface Intento {
  /** La ruta de la carpeta del Anime. */
  folder: string | null;
  servidores: number | null;
  videoServer: string | null;
  /** Lo que hay a medias en el disco, si se podrá seguir. */
  saved: SavedVideo | null;
  /** Lo que falta por bajar, si se sabe. */
  neededBytes: number | null;
}

/** Un video a medias, y el Servidor del que venía. */
type LeftFrom = LeftVideo & Parcial;

export function createDescargar(dependencies: DescargarDependencies): Descargar {
  const { openRoot, carpetas, parciales, readServidores, resolve, measure, transports } =
    dependencies;

  /** Los videos de ese Episodio que ya están en la carpeta de su Anime. */
  async function findOnDisk(root: Root, folder: string, episodio: EpisodioDescarga) {
    const files = await root.listFiles(folder);
    return files.filter((file) => episodioOfFile(file, episodio) === episodio.number);
  }

  /** Antes de bajar nada, comprueba que lo que ya hay se pueda reemplazar: que lo creara la app. */
  async function assertReplaceable(root: Root, folder: string, files: DiskFile[]) {
    const [first] = files;
    const own = await Promise.all(files.map(({ name }) => root.isOwn(folder, name)));
    if (first && !own.includes(true)) throw new DiskError("foreign-file", first.path);
  }

  /** Lo que quedó a medias de ese Episodio, si se sabe de qué video es. */
  async function findLeft(root: Root, folder: string, episodio: EpisodioDescarga) {
    const parcial = parciales.find(episodio);
    const file = parcial && (await root.findPartial(folder, partialName(episodio)));
    if (!file || file.sizeBytes === 0 || file.sizeBytes > parcial.totalBytes) return null;
    return { ...parcial, ...file } satisfies LeftFrom;
  }

  async function readPage(episodio: EpisodioDescarga, signal: AbortSignal) {
    const reading = await readServidores(episodio, signal);
    signal.throwIfAborted();
    if (reading.status === "read") return reading.value;
    throw new DescargaError(
      reading.status === "changed" ? "jkanime-changed" : "jkanime-unresponsive",
    );
  }

  /** Baja ese enlace al disco, con su nombre definitivo, y comprueba que quedó bien. */
  async function save(
    root: Root,
    episodio: EpisodioDescarga,
    { servidor, enlace }: FoundEnlace,
    left: LeftVideo | null,
    intento: Intento,
    { signal, onStage }: DescargarOptions,
  ) {
    const transport = transports[enlace.kind];
    if (!transport) throw new UnusableEnlaceError(`No se sabe bajar ${enlace.kind}`);
    const assertSize = (bytes: number) => {
      if (bytes < (servidor.sizeBytes ?? 0) * minSizeRatio) {
        throw new UnusableEnlaceError("Pesa muy poco para ser el Episodio");
      }
    };
    const assertSpace = (neededBytes: number | null, freeBytes: number | null) => {
      intento.neededBytes = neededBytes;
      if ((neededBytes ?? 0) > (freeBytes ?? Number.POSITIVE_INFINITY)) {
        throw new DiskError("no-space", root.path);
      }
    };
    let resumed: Extract<DescargaStage, { name: "downloading" }>["resumed"] = null;
    let canResume = false;

    const { file, sizeBytes, extension } = await transport(enlace, {
      signal,
      left: left && {
        ...left,
        append: async () => {
          assertSpace(left.totalBytes - left.sizeBytes, root.freeBytes);
          const file = await left.append();
          resumed = {
            fromBytes: left.sizeBytes,
            sinceClose: parciales.isFromBefore(episodio),
          };
          parciales.touch(episodio);
          canResume = true;
          return file;
        },
      },
      openFile: async (totalBytes, identity) => {
        if (totalBytes !== null) assertSize(totalBytes);
        const known = await carpetas.find(root, episodio);
        // Lo que hubiera a medias deja su sitio.
        const old = known ? await root.findPartial(known, partialName(episodio)) : null;
        const { freeBytes } = root;
        assertSpace(totalBytes, freeBytes === null ? null : freeBytes + (old?.sizeBytes ?? 0));
        const folder = known ?? (await carpetas.create(root, episodio));
        intento.folder = root.pathOf(folder);
        // En este orden: si la app se cierra a la mitad, no queda dicho que es de otro video.
        parciales.forget(episodio);
        intento.saved = null;
        const file = await root.openPartial(folder, partialName(episodio));
        if (identity)
          parciales.set(episodio, {
            servidor: servidor.name,
            playerUrl: servidor.playerUrl,
            ...identity,
          });
        parciales.touch(episodio);
        canResume = identity !== undefined;
        return file;
      },
      onProgress: (receivedBytes, totalBytes) => {
        intento.neededBytes = totalBytes && totalBytes - receivedBytes;
        if (canResume && totalBytes !== null) intento.saved = { receivedBytes, totalBytes };
        onStage({ name: "downloading", receivedBytes, totalBytes, bytesPerSecond: null, resumed });
      },
    });

    onStage({ name: "verifying" });
    try {
      assertSize(sizeBytes);
      signal.throwIfAborted();
    } catch (error) {
      await file.close();
      throw error;
    }
    const finalName = `${episodioFileName(episodio.number)}.${extension}`;
    const saved = await file.finish(finalName, sizeBytes);
    // Terminó, o hay que empezar de cero.
    parciales.forget(episodio);
    if (saved?.sizeBytes !== sizeBytes) {
      intento.saved = null;
      throw new DescargaError("incomplete");
    }
    return saved;
  }

  async function run(
    root: Root,
    episodio: EpisodioEnCola,
    intento: Intento,
    options: DescargarOptions,
  ): Promise<DescargaOutcome> {
    const { signal, onStage } = options;
    const folder = await carpetas.find(root, episodio);
    intento.folder = folder && root.pathOf(folder);
    const onDisk = folder ? await findOnDisk(root, folder, episodio) : [];
    const [existing] = onDisk;
    if (folder && episodio.isAgain) await assertReplaceable(root, folder, onDisk);
    else if (existing) {
      const { path, sizeBytes } = existing;
      return { status: "completed", path, sizeBytes, videoServer: null, resolution: null };
    }
    const left = folder ? await findLeft(root, folder, episodio) : null;
    if (left) intento.saved = { receivedBytes: left.sizeBytes, totalBytes: left.totalBytes };

    const servidores = await readPage(episodio, signal);
    intento.servidores = servidores.length;
    const resumeWith = left && servidores.find((servidor) => isServidorOf(servidor, left));
    const search = searchEnlaces(servidores, {
      resolve: (group, stopped) => resolve(episodio, group, stopped),
      measure,
      canUse: ({ kind }) => transports[kind] !== undefined,
      signal,
      onTry: (position, total) => onStage({ name: "resolving", servidor: { position, total } }),
      resumeWith,
    });
    for (let found = await search.best(); found; found = await search.best()) {
      signal.throwIfAborted();
      const { name } = found.servidor;
      intento.videoServer = name;
      try {
        const own = found.servidor === resumeWith ? left : null;
        const saved = await save(root, episodio, found, own, intento, options);
        return { status: "completed", ...saved, videoServer: name, resolution: found.resolution };
      } catch (error) {
        if (!(error instanceof UnusableEnlaceError)) throw error;
        // Sin el enlace, que puede llevar tokens.
        console.warn(`${name} no sirve: ${error.message}`);
      }
    }
    signal.throwIfAborted();
    throw new DescargaError("no-link");
  }

  /** La cola espera a que haya sitio para lo que falta. */
  async function waitForSpace(root: Root, { neededBytes, saved }: Intento): Promise<Waiting> {
    const check = async (): Promise<WaitCause | null> => {
      const opened = await openRoot();
      // Lo que pase con la Carpeta raíz ya lo dirá el siguiente intento.
      if (!opened.ok) return null;
      const { freeBytes, path } = opened.root;
      const missing = (neededBytes ?? usualBytes) - (freeBytes ?? Number.POSITIVE_INFINITY);
      if (missing <= 0) return null;
      return { name: "no-space", path, missingBytes: neededBytes === null ? null : missing };
    };
    const cause = await check();
    return {
      status: "waiting",
      cause: cause ?? { name: "no-space", path: root.path, missingBytes: null },
      saved,
      recheck: check,
    };
  }

  /** La cola espera a la Carpeta raíz. */
  function waitForFolder(
    opened: Extract<OpenedRoot, { ok: false }>,
    saved: SavedVideo | null,
  ): Waiting {
    const causeOf = ({ path, problem }: typeof opened): WaitCause => ({
      name: "no-folder",
      path,
      problem,
    });
    return {
      status: "waiting",
      cause: causeOf(opened),
      saved,
      recheck: async () => {
        const again = await openRoot();
        return again.ok ? null : causeOf(again);
      },
    };
  }

  /** Qué significa un fallo para la cola. */
  async function explain(error: unknown, intento: Intento): Promise<DescargaOutcome> {
    if (error instanceof PlayerLostError) return { status: "interrupted" };
    // Al desconectar un disco, el sistema puede dar cualquier error.
    const opened = await openRoot();
    if (!opened.ok) return waitForFolder(opened, intento.saved);
    if (error instanceof DiskError && error.problem === "no-space") {
      return waitForSpace(opened.root, intento);
    }
    const { servidores, saved, videoServer } = intento;
    const reason = reasonOf(error);
    const path =
      reason === "foreign-file" && error instanceof DiskError
        ? basename(error.path)
        : reason === "not-writable"
          ? (intento.folder ?? opened.root.path)
          : null;
    return { status: "failed", fallo: { reason, servidores, path, saved }, videoServer };
  }

  return async (episodio, options) => {
    const intento: Intento = {
      folder: null,
      servidores: null,
      videoServer: null,
      saved: null,
      neededBytes: null,
    };
    try {
      const opened = await openRoot();
      if (!opened.ok) return waitForFolder(opened, null);
      return await run(opened.root, episodio, intento, options);
    } catch (error) {
      if (options.signal.aborted) return { status: "cancelled" };
      console.error(`No se descargó ${episodio.slug}/${episodio.number}:`, error);
      return explain(error, intento);
    }
  };
}

const partialName = ({ number }: EpisodioDescarga) => `${episodioFileName(number)}.part`;

function reasonOf(error: unknown): FalloReason {
  if (error instanceof DescargaError) return error.reason;
  if (error instanceof ConnectionLostError) return "network";
  if (!(error instanceof DiskError)) return "unknown";
  const { problem } = error;
  // La Carpeta raíz está: lo que falta es algo suyo, que el siguiente intento vuelve a crear.
  return problem === "missing" || problem === "no-space" ? "unknown" : problem;
}
