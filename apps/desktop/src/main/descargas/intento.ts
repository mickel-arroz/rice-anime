import type {
  DescargaStage,
  EpisodioDescarga,
  EpisodioRef,
  FalloReason,
  SavedVideo,
} from "../../shared/descargas.ts";
import type { JkanimeReading } from "../../shared/jkanime.ts";
import { DiskError, type DiskFile, type PartialFile, type Root } from "../file-guard.ts";
import type { Servidor } from "../jkanime/reader.ts";
import type { Measure } from "./calidad.ts";
import type { Carpetas } from "./carpetas.ts";
import {
  type EnlaceDirecto,
  type FoundEnlace,
  type ResolveEnlaces,
  searchEnlaces,
  VerificationNeededError,
} from "./enlaces.ts";
import { episodioFileName, episodioOfFile } from "./nombres.ts";
import { isServidorOf, type Parcial, type Parciales } from "./parciales.ts";
import { DefectiveVideoError, TransientEnlaceError, UnusableEnlaceError } from "./servidor-http.ts";
import type { LeftVideo, Transport, VideoIdentity } from "./transporte.ts";

/** Un Episodio que toca bajar. */
export interface EpisodioPorBajar extends EpisodioDescarga {
  /** Se pidió volver a descargarlo: se baja aunque ya esté en el disco. */
  isAgain: boolean;
}

export interface IntentoDependencies {
  carpetas: Carpetas;
  parciales: Parciales;
  readServidores(episodio: EpisodioRef, signal: AbortSignal): Promise<JkanimeReading<Servidor[]>>;
  /** Espera a que el Usuario pase la Verificación anti-bots que pide esa página de jkanime. */
  passVerification(url: string, signal: AbortSignal): Promise<void>;
  resolve: ResolveEnlaces;
  measure: Measure;
  /** Cómo se baja cada tipo de enlace. Los de un tipo que no está no se usan. */
  transports: Partial<Record<EnlaceDirecto["kind"], Transport>>;
  /** Si esta PC tiene internet, comprobado en el momento. */
  hasInternet(): Promise<boolean>;
}

/** Las veces que un Servidor puede dar un video con un trozo de menos: la primera pudo ser esta PC. */
const maxDefective = 2;

/** Lo que una Descarga recuerda de un intento a otro. */
export interface Memoria {
  /** El mejor Servidor, que falló quizá solo por ahora: se vuelve a él antes que a ninguno. */
  best: Servidor | null;
  /** Ya se pasó una verificación para los reproductores de jkanime. */
  hasVerified: boolean;
  /** Los que dieron un video con un trozo de menos, una vez por cada una. A la segunda se descartan. */
  defective: Servidor[];
}
export const newMemoria = (): Memoria => ({ best: null, hasVerified: false, defective: [] });

export interface IntentoOptions {
  signal: AbortSignal;
  onStage(stage: DescargaStage): void;
  /** No habrá otro: si el mejor Servidor falla, toca probar los demás. */
  isLast: boolean;
  /** Si no hay internet, lo dice y espera a que vuelva. Devuelve si hizo falta. */
  waitForInternet(signal: AbortSignal): Promise<boolean>;
}

/** El reproductor puede enseñar antes un anuncio, que pesa muchísimo menos que el Episodio. */
const minSizeRatio = 0.1;

export class DescargaError extends Error {
  override name = "DescargaError";
  readonly reason: FalloReason;

  constructor(reason: FalloReason) {
    super(reason);
    this.reason = reason;
  }
}

/** Lo que se va sabiendo de un intento, para explicar cómo terminó. */
export interface Progreso {
  /** La ruta de la carpeta del Anime. */
  folder: string | null;
  servidores: number | null;
  videoServer: string | null;
  /** Lo que falta por bajar, si se sabe. */
  neededBytes: number | null;
}

export interface VideoGuardado {
  path: string;
  sizeBytes: number;
  /** De dónde bajó. `null` si ya estaba en el disco. */
  videoServer: string | null;
  alreadyOnDisk: boolean;
}

export type Intento = ReturnType<typeof createIntento>;

/** Un intento de bajar un Episodio. `run` se llama una vez, y falla si no lo consigue. */
export function createIntento(
  dependencies: IntentoDependencies,
  episodio: EpisodioPorBajar,
  memoria: Memoria,
  { signal, onStage, isLast, waitForInternet }: IntentoOptions,
) {
  const { carpetas, parciales, readServidores, resolve, measure, transports } = dependencies;
  const progreso: Progreso = {
    folder: null,
    servidores: null,
    videoServer: null,
    neededBytes: null,
  };
  const partialName = `${episodioFileName(episodio.number)}.part`;

  /** Los videos de ese Episodio que ya están en la carpeta de su Anime. */
  async function findOnDisk(root: Root, folder: string) {
    const files = await root.listFiles(folder);
    return files.filter((file) => episodioOfFile(file, episodio) === episodio.number);
  }

  /** Lo que quedó a medias de ese Episodio, si se sabe de qué video es. */
  async function findLeft(root: Root): Promise<(LeftVideo & Parcial) | null> {
    const parcial = parciales.find(episodio);
    const folder = parcial && (await carpetas.find(root, episodio));
    const file = folder && (await root.findPartial(folder, partialName));
    if (!file || file.sizeBytes === 0 || file.sizeBytes > parcial.totalBytes) return null;
    return { ...parcial, ...file };
  }

  async function readPage() {
    const reading = await readServidores(episodio, signal);
    signal.throwIfAborted();
    if (reading.status === "read") return reading.value;
    throw new DescargaError(
      reading.status === "changed" ? "jkanime-changed" : "jkanime-unresponsive",
    );
  }

  function assertSpace(root: Root, neededBytes: number | null, freeBytes = root.freeBytes) {
    progreso.neededBytes = neededBytes;
    if ((neededBytes ?? 0) > (freeBytes ?? Number.POSITIVE_INFINITY)) {
      throw new DiskError("no-space", root.path);
    }
  }

  /** Abre el archivo parcial, vacío. Lo que hubiera a medias deja su sitio. */
  async function openEmpty(
    root: Root,
    servidor: Servidor,
    totalBytes: number | null,
    identity: VideoIdentity | undefined,
  ): Promise<PartialFile> {
    const known = await carpetas.find(root, episodio);
    const old = known ? await root.findPartial(known, partialName) : null;
    const { freeBytes } = root;
    assertSpace(root, totalBytes, freeBytes && freeBytes + (old?.sizeBytes ?? 0));
    const folder = known ?? (await carpetas.create(root, episodio));
    progreso.folder = root.pathOf(folder);
    // En este orden: si la app se cierra a la mitad, no queda dicho que es de otro video.
    parciales.forget(episodio);
    const file = await root.openPartial(folder, partialName);
    if (identity) {
      const { name, playerUrl } = servidor;
      parciales.set(episodio, {
        servidor: name,
        playerUrl,
        ...identity,
        isExhausted: false,
      });
    }
    parciales.touch(episodio);
    return file;
  }

  /** Baja ese enlace al disco, con su nombre definitivo, y comprueba que quedó bien. */
  async function save(root: Root, { servidor, enlace }: FoundEnlace, left: LeftVideo | null) {
    const transport = transports[enlace.kind];
    if (!transport) throw new UnusableEnlaceError(`No se sabe bajar ${enlace.kind}`);
    const assertSize = (bytes: number) => {
      if (bytes < (servidor.sizeBytes ?? 0) * minSizeRatio) {
        throw new UnusableEnlaceError("Pesa muy poco para ser el Episodio");
      }
    };
    let resumed: Extract<DescargaStage, { name: "downloading" }>["resumed"] = null;

    const { file, sizeBytes, extension } = await transport(enlace, {
      signal,
      waitForInternet,
      left: left && {
        ...left,
        append: async () => {
          assertSpace(root, left.totalBytes - left.sizeBytes);
          const file = await left.append();
          resumed = { fromBytes: left.sizeBytes, sinceClose: parciales.isFromBefore(episodio) };
          parciales.touch(episodio);
          return file;
        },
      },
      openFile: async (totalBytes, identity) => {
        if (totalBytes !== null) assertSize(totalBytes);
        return openEmpty(root, servidor, totalBytes, identity);
      },
      onProgress: (receivedBytes, totalBytes) => {
        progreso.neededBytes = totalBytes && totalBytes - receivedBytes;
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
    const saved = await file.finish(`${episodioFileName(episodio.number)}.${extension}`, sizeBytes);
    // Terminó, o hay que empezar de cero.
    parciales.forget(episodio);
    if (saved?.sizeBytes !== sizeBytes) throw new DescargaError("incomplete");
    return saved;
  }

  /** Busca el mejor enlace que quede y lo baja. */
  async function download(root: Root, left: (LeftVideo & Parcial) | null): Promise<VideoGuardado> {
    const servidores = await readPage();
    progreso.servidores = servidores.length;
    const { best } = memoria;
    const leftFrom =
      left && !left.isExhausted && servidores.find((servidor) => isServidorOf(servidor, left));
    const isSame = (a: Servidor, b: Servidor) => a.name === b.name && a.playerUrl === b.playerUrl;
    const isDiscarded = (servidor: Servidor) =>
      memoria.defective.filter((one) => isSame(one, servidor)).length >= maxDefective;
    const resumeWith = leftFrom ?? servidores.find((servidor) => best && isSame(servidor, best));
    let isAskedAgain = false;
    /** Ya se pasó: si un reproductor la vuelve a pedir, se sigue sin él, para no pedirla sin fin. */
    const skipIfAsks = async (enlace: Promise<EnlaceDirecto | null>) => {
      try {
        return await enlace;
      } catch (error) {
        if (!(error instanceof VerificationNeededError) || !memoria.hasVerified) throw error;
        isAskedAgain = true;
        return null;
      }
    };
    const search = searchEnlaces(
      servidores.filter((servidor) => !isDiscarded(servidor)),
      {
        resolve: (group, stopped) => resolve(episodio, group, stopped).map(skipIfAsks),
        measure,
        canUse: ({ kind }) => transports[kind] !== undefined,
        signal,
        onTry: (position, total) => onStage({ name: "resolving", servidor: { position, total } }),
        resume: resumeWith ? { servidor: resumeWith, hasLeft: Boolean(leftFrom) } : null,
        isLast,
        hasInternet: dependencies.hasInternet,
      },
    );
    for (let found = await search.best(); found; found = await search.best()) {
      signal.throwIfAborted();
      const { servidor } = found;
      const own = left && isServidorOf(servidor, left) ? left : null;
      progreso.videoServer = servidor.name;
      try {
        const saved = await save(root, found, own);
        return { ...saved, videoServer: servidor.name, alreadyOnDisk: false };
      } catch (error) {
        if (error instanceof DefectiveVideoError) memoria.defective.push(servidor);
        if (error instanceof TransientEnlaceError && !isDiscarded(servidor)) {
          memoria.best = servidor;
          const kept = await findLeft(root);
          const hasLeft = kept !== null && !kept.isExhausted && isServidorOf(servidor, kept);
          await search.failed(error, hasLeft);
        } else if (error instanceof TransientEnlaceError || error instanceof UnusableEnlaceError) {
          memoria.best = null;
        } else throw error;
        // Sin el enlace, que puede llevar tokens.
        console.warn(`${servidor.name} no sirve: ${error.message}`);
      }
    }
    signal.throwIfAborted();
    throw new DescargaError(isAskedAgain ? "jkanime-verification" : "no-link");
  }

  return {
    progreso,

    /** Lo que hay a medias en el disco, y se podrá seguir. */
    async findSaved(root: Root): Promise<SavedVideo | null> {
      const left = await findLeft(root).catch(() => null);
      return left && { receivedBytes: left.sizeBytes, totalBytes: left.totalBytes };
    },

    async run(root: Root): Promise<VideoGuardado> {
      const folder = await carpetas.find(root, episodio);
      progreso.folder = folder && root.pathOf(folder);
      const onDisk = folder ? await findOnDisk(root, folder) : [];
      const [existing] = onDisk;
      if (folder && episodio.isAgain) await assertReplaceable(root, folder, onDisk);
      else if (existing) {
        const { path, sizeBytes } = existing;
        return { path, sizeBytes, videoServer: null, alreadyOnDisk: true };
      }
      while (true) {
        try {
          return await download(root, await findLeft(root));
        } catch (error) {
          if (!(error instanceof VerificationNeededError)) throw error;
          onStage({ name: "resolving", servidor: null });
          await dependencies.passVerification(error.url, signal);
          memoria.hasVerified = true;
        }
      }
    },
  };
}

/** Antes de bajar nada, comprueba que lo que ya hay se pueda reemplazar: que lo creara la app. */
async function assertReplaceable(root: Root, folder: string, files: DiskFile[]) {
  const [first] = files;
  const own = await Promise.all(files.map(({ name }) => root.isOwn(folder, name)));
  if (first && !own.includes(true)) throw new DiskError("foreign-file", first.path);
}
