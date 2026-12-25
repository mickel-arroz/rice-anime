import { maxDefective, minSizeRatio, type SitioId, sitioReasons } from "@rice-anime/shared";
import type {
  DescargaStage,
  EpisodioDescarga,
  EpisodioRef,
  FalloReason,
  SavedVideo,
} from "../../shared/descargas.ts";
import type { SitioReading } from "../../shared/sitios.ts";
import { DiskError, type DiskFile, type PartialFile, type Root } from "../file-guard.ts";
import { type Servidor, type ServidoresLeidos, servidorKey } from "../sitios/adapter.ts";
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
import { areValid, bytesOf, type Tramo } from "./tramos.ts";
import type { LeftVideo, Transport, VideoIdentity } from "./transporte.ts";

/** Un Episodio que toca bajar. */
export interface EpisodioPorBajar extends EpisodioDescarga {
  /** Se pidió volver a descargarlo: se baja aunque ya esté en el disco. */
  isAgain: boolean;
}

/** Lo que hace falta de un Sitio para bajar sus Episodios. */
export interface SitioDeDescargas {
  readServidores(
    episodio: EpisodioRef,
    signal: AbortSignal,
  ): Promise<SitioReading<ServidoresLeidos>>;
  /**
   * Espera a que el Usuario pase la Verificación anti-bots que pide esa página del Sitio, o todo él si es
   * `null`. Solo falla si se detiene `signal`.
   */
  passVerification(url: string | null, signal: AbortSignal): Promise<void>;
  resolve: ResolveEnlaces;
}

export interface IntentoDependencies {
  carpetas: Carpetas;
  parciales: Parciales;
  sitios: Record<SitioId, SitioDeDescargas>;
  measure: Measure;
  /** Cómo se baja cada tipo de enlace. Los de un tipo que no está no se usan. */
  transports: Partial<Record<EnlaceDirecto["kind"], Transport>>;
  /** Si esta PC tiene internet, comprobado en el momento. */
  hasInternet(): Promise<boolean>;
}

/** Lo que una Descarga recuerda de un intento a otro. */
export interface Memoria {
  /** El mejor Servidor, que falló quizá solo por ahora: se vuelve a él antes que a ninguno. */
  best: Servidor | null;
  /** Ya se pasó la verificación que pedían los reproductores del Sitio. */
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

/**
 * Un intento de bajar un Episodio. `run` se llama una vez, y falla si no lo consigue: con
 * `VerificationNeededError`, si antes el Usuario tiene que pasar la verificación.
 */
export function createIntento(
  dependencies: IntentoDependencies,
  episodio: EpisodioPorBajar,
  memoria: Memoria,
  { signal, onStage, isLast, waitForInternet }: IntentoOptions,
) {
  const { carpetas, parciales, measure, transports } = dependencies;
  const { readServidores, resolve } = dependencies.sitios[episodio.sitio];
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
    return files.filter((file) => episodioOfFile(file, episodio, folder) === episodio.number);
  }

  /** Lo que quedó a medias de ese Episodio, si se sabe de qué video es. */
  async function findLeft(root: Root): Promise<(Parcial & LeftVideo) | null> {
    const parcial = parciales.find(episodio);
    const folder = parcial && (await carpetas.find(root, episodio));
    const file = folder && (await root.findPartial(folder, partialName));
    if (!file) return null;
    const tramos = tramosOf(parcial, file.sizeBytes);
    return tramos && { ...parcial, read: file.read, open: file.open, tramos };
  }

  async function readPage() {
    const reading = await readServidores(episodio, signal);
    signal.throwIfAborted();
    if (reading.status === "read") {
      if (reading.value === "dubbed-only") throw new DescargaError("dubbed-only");
      return reading.value;
    }
    if (reading.status === "verification") throw new VerificationNeededError(null);
    throw new DescargaError(
      reading.status === "changed" ? sitioReasons.changed : sitioReasons.unresponsive,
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
        open: async () => {
          const fromBytes = bytesOf(left.tramos);
          assertSpace(root, left.totalBytes - fromBytes);
          const file = await left.open();
          resumed = { fromBytes, sinceClose: parciales.isFromBefore(episodio) };
          parciales.touch(episodio);
          return file;
        },
      },
      openFile: async (totalBytes, identity) => {
        if (totalBytes !== null) assertSize(totalBytes);
        // Lo que había resultó ser de otro video.
        resumed = null;
        return openEmpty(root, servidor, totalBytes, identity);
      },
      onProgress: (receivedBytes, totalBytes) => {
        progreso.neededBytes = totalBytes && totalBytes - receivedBytes;
        onStage({ name: "downloading", receivedBytes, totalBytes, bytesPerSecond: null, resumed });
      },
      onSaved: (tramos) => parciales.setTramos(episodio, tramos),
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
  async function download(root: Root, left: (Parcial & LeftVideo) | null): Promise<VideoGuardado> {
    const servidores = await readPage();
    progreso.servidores = servidores.length;
    const { best } = memoria;
    const leftFrom =
      left && !left.isExhausted && servidores.find((servidor) => isServidorOf(servidor, left));
    const isSame = (a: Servidor, b: Servidor) =>
      servidorKey(a.name) === servidorKey(b.name) && a.playerUrl === b.playerUrl;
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
        sitio: episodio.sitio,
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
    throw new DescargaError(isAskedAgain ? sitioReasons.verification : "no-link");
  }

  return {
    progreso,

    /** Lo que hay a medias en el disco, y se podrá seguir. */
    async findSaved(root: Root): Promise<SavedVideo | null> {
      const left = await findLeft(root).catch(() => null);
      return left && { receivedBytes: bytesOf(left.tramos), totalBytes: left.totalBytes };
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
      return download(root, await findLeft(root));
    },
  };
}

/**
 * Lo que ya se bajó de un video a medias, si su archivo pesa lo que debe. Con el tamaño reservado y sin sus
 * tramos no se sabe qué son ceros: se empieza de cero.
 */
function tramosOf({ tramos, totalBytes }: Parcial, sizeBytes: number): readonly Tramo[] | null {
  if (!tramos) {
    return sizeBytes > 0 && sizeBytes < totalBytes ? [{ start: 0, end: sizeBytes }] : null;
  }
  const isUsable = tramos.length > 0 && sizeBytes === totalBytes && areValid(tramos, totalBytes);
  return isUsable ? tramos : null;
}

/** Antes de bajar nada, comprueba que lo que ya hay se pueda reemplazar: que lo creara la app. */
async function assertReplaceable(root: Root, folder: string, files: DiskFile[]) {
  const [first] = files;
  const own = await Promise.all(files.map(({ name }) => root.isOwn(folder, name)));
  if (first && !own.includes(true)) throw new DiskError("foreign-file", first.path);
}
