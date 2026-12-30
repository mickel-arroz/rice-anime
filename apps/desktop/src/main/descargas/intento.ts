import {
  type FichaRef,
  maxDoubtfulSeconds,
  maxSilentRetries,
  minSizeRatio,
  type SitioId,
} from "@rice-anime/shared";
import type {
  DescargaStage,
  EpisodioDescarga,
  FalloReason,
  Origen,
  SavedVideo,
} from "../../shared/descargas.ts";
import { DiskError, type DiskFile, type PartialFile, type Root } from "../file-guard.ts";
import { type ConActivos, getActivosDeLaApp } from "../sitios/activos.ts";
import type { Servidor } from "../sitios/adapter.ts";
import type { Measure } from "./calidad.ts";
import type { Carpetas } from "./carpetas.ts";
import { removeBadTimecodes } from "./codigos-de-tiempo.ts";
import type { Conexiones } from "./conexiones.ts";
import {
  type EnlaceDirecto,
  type FoundEnlace,
  type ServidorDeSitio,
  searchEnlaces,
} from "./enlaces.ts";
import {
  createEpisodioEnSitios,
  type FindFicha,
  isDiscarded,
  isSameServidor,
  type MemoriaDeServidores,
  type SitioDeDescargas,
} from "./episodio-en-sitios.ts";
import { readMp4 } from "./mp4.ts";
import { episodioFileName, episodioOfFile } from "./nombres.ts";
import { isServidorOf, type Parcial, type ParcialDeArchivo, type Parciales } from "./parciales.ts";
import { createReintentos, type Fuente, type Reintentos } from "./reintentos.ts";
import { DefectiveVideoError, TransientEnlaceError, UnusableEnlaceError } from "./servidor-http.ts";
import { areValid, bytesOf, type Tramo } from "./tramos.ts";
import type { LeftVideo, Transport, Transported, VideoIdentity } from "./transporte.ts";

/** Un Episodio que toca bajar. */
export interface EpisodioPorBajar extends EpisodioDescarga {
  /** Se pidió volver a descargarlo: se baja aunque ya esté en el disco. */
  isAgain: boolean;
}

export interface IntentoDependencies extends ConActivos {
  carpetas: Carpetas;
  parciales: Parciales;
  sitios: Record<SitioId, SitioDeDescargas>;
  measure: Measure;
  /** Cómo se baja cada tipo de enlace. Los de un tipo que no está no se usan. */
  transports: Partial<Record<EnlaceDirecto["kind"], Transport>>;
  /** Las que se pueden abrir a la vez con ese Servidor de video. */
  conexionesDe(servidor: string): Conexiones;
  /** Si esta PC tiene internet, comprobado en el momento. */
  hasInternet(): Promise<boolean>;
}

/** Lo que una Descarga recuerda de un intento a otro. */
export interface Memoria extends MemoriaDeServidores {
  /** El mejor Servidor, que falló quizá solo por ahora: se vuelve a él antes que a ninguno. */
  best: ServidorDeSitio | null;
  reintentos: Reintentos;
}
export const newMemoria = (): Memoria => ({
  ...{ best: null, hasVerified: false, defective: [] },
  reintentos: createReintentos(),
});

export interface IntentoOptions {
  findFicha: FindFicha;
  signal: AbortSignal;
  onStage(stage: DescargaStage): void;
  /** Cuántas veces se reintenta lo mismo. Si se acaban las de un Servidor, toca probar los demás. */
  maxRetries: number;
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
  videoServer: string | null;
  /** Lo que falta por bajar, si se sabe. */
  neededBytes: number | null;
}

export interface VideoGuardado {
  path: string;
  sizeBytes: number;
  /** De dónde bajó: la Ficha y su Servidor de video. `null` si ya estaba en el disco. */
  desde: (FichaRef & { videoServer: string }) | null;
}

export type Intento = ReturnType<typeof createIntento>;

/**
 * Un intento de bajar un Episodio, del Sitio que sea. `run` se llama una vez, y falla si no lo consigue: con
 * `ApartadoError`, si antes el Usuario tiene que hacer algo.
 */
export function createIntento(
  dependencies: IntentoDependencies,
  episodio: EpisodioPorBajar,
  memoria: Memoria,
  { findFicha, signal, onStage, maxRetries, waitForInternet }: IntentoOptions,
) {
  const { carpetas, parciales, sitios, measure, transports, conexionesDe } = dependencies;
  // Los mismos durante todo el intento, aunque cambie la lista.
  const activos = (dependencies.getActivos ?? getActivosDeLaApp)();
  const progreso: Progreso = {
    folder: null,
    videoServer: null,
    neededBytes: null,
  };
  const enSitios = createEpisodioEnSitios(
    { sitios, activos, findFicha },
    episodio,
    memoria,
    signal,
  );
  const partialName = `${episodioFileName(episodio.number)}.part`;
  /** De qué video es su archivo a medias. `null` mientras no se sabe en qué carpeta va. */
  let archivo: ParcialDeArchivo | null = null;
  const openArchivo = (folder: string) => {
    const fichas = carpetas.fichasOf(folder);
    archivo = parciales.of({ folder, name: partialName, number: episodio.number, fichas });
    return archivo;
  };

  /** Los videos de ese Episodio que ya están en la carpeta de su Anime. */
  async function findOnDisk(root: Root, folder: string) {
    const files = await root.listFiles(folder);
    return files.filter((file) => episodioOfFile(file, episodio, folder) === episodio.number);
  }

  /** Lo que dura el más largo de los demás Episodios de su Anime, o `null` si no se sabe de ninguno. */
  async function findLongest(root: Root): Promise<number | null> {
    const folder = await carpetas.find(root, episodio);
    if (!folder) return null;
    let longest: number | null = null;
    for (const file of await root.listFiles(folder)) {
      const number = episodioOfFile(file, episodio, folder);
      if (number === null || number === episodio.number) continue;
      const read = (position: number, length: number) =>
        root.readFile(folder, file.name, position, length);
      // Uno que no se puede leer no dice nada.
      const video = await readMp4(read, file.sizeBytes).catch(() => null);
      for (const { seconds } of video?.tracks ?? []) {
        if (seconds > (longest ?? 0)) longest = seconds;
      }
      // Con uno largo ya se sabe que el Anime no es de Episodios cortos.
      if (longest !== null && longest > maxDoubtfulSeconds) break;
    }
    return longest;
  }

  /** Lo que quedó a medias de ese Episodio, si se sabe de qué video es. */
  async function findLeft(root: Root): Promise<(Parcial & LeftVideo) | null> {
    const folder = await carpetas.find(root, episodio);
    const parcial = folder && openArchivo(folder).find();
    const file = parcial && (await root.findPartial(folder, partialName));
    if (!file) return null;
    const tramos = tramosOf(parcial, file.sizeBytes);
    return tramos && { ...parcial, read: file.read, open: file.open, tramos };
  }

  /** Lo que hizo fallar la búsqueda, y se puede volver a probar. */
  let fallaron: Fuente[] = ["descarga"];

  function assertSpace(root: Root, neededBytes: number | null, freeBytes = root.freeBytes) {
    progreso.neededBytes = neededBytes;
    if ((neededBytes ?? 0) > (freeBytes ?? Number.POSITIVE_INFINITY)) {
      throw new DiskError("no-space", root.path);
    }
  }

  /** Abre el archivo parcial, vacío. Lo que hubiera a medias deja su sitio. */
  async function openEmpty(
    root: Root,
    servidor: ServidorDeSitio,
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
    const archivo = openArchivo(folder);
    archivo.forget();
    const file = await root.openPartial(folder, partialName);
    if (identity) {
      const { sitio, name, playerUrl } = servidor;
      archivo.set({
        ...{ sitio, servidor: name },
        playerUrl,
        ...identity,
        isExhausted: false,
      });
    }
    archivo.touch();
    return file;
  }

  /** Baja ese enlace al disco, con su nombre definitivo, y comprueba que quedó bien. */
  async function save(root: Root, { servidor, enlace }: FoundEnlace, left: LeftVideo | null) {
    const transport = transports[enlace.kind];
    if (!transport) throw new UnusableEnlaceError(`No se sabe bajar ${enlace.kind}`);
    let resumed: Extract<DescargaStage, { name: "downloading" }>["resumed"] = null;
    const origen: Origen = { sitio: servidor.sitio, videoServer: servidor.name };

    const video = await transport(enlace, {
      signal,
      waitForInternet,
      conexiones: conexionesDe(servidor.name),
      left: left && {
        ...left,
        open: async () => {
          const fromBytes = bytesOf(left.tramos);
          assertSpace(root, left.totalBytes - fromBytes);
          const file = await left.open();
          resumed = { fromBytes, sinceClose: archivo?.isFromBefore() ?? false };
          archivo?.touch();
          return file;
        },
      },
      openFile: async (totalBytes, identity) => {
        if (totalBytes !== null) assertSize(servidor, totalBytes);
        // Lo que había resultó ser de otro video.
        resumed = null;
        return openEmpty(root, servidor, totalBytes, identity);
      },
      onProgress: (receivedBytes, totalBytes) => {
        progreso.neededBytes = totalBytes && totalBytes - receivedBytes;
        const received = { receivedBytes, totalBytes, bytesPerSecond: null };
        onStage({ name: "downloading", origen, ...received, resumed });
      },
      onSaved: (tramos) => archivo?.setTramos(tramos),
    });

    return finish(video, servidor);
  }

  /** Comprueba un video que ya llegó entero, lo arregla si hace falta, y le da su nombre definitivo. */
  async function finish(
    { file, sizeBytes, extension }: Transported,
    servidor: ServidorDeSitio,
  ): Promise<VideoGuardado> {
    const { sitio, slug, name, playerUrl } = servidor;
    onStage({ name: "verifying" });
    try {
      assertSize(servidor, sizeBytes);
      signal.throwIfAborted();
      const onSafe = () =>
        archivo?.set({
          ...{ sitio, servidor: name, playerUrl, totalBytes: sizeBytes, extension },
          ...{ etag: null, lastModified: null, isExhausted: false },
          tramos: [{ start: 0, end: sizeBytes }],
          completo: { slug },
        });
      if (extension === "mp4") await removeBadTimecodes(file, sizeBytes, { signal, onSafe });
    } catch (error) {
      await file.close();
      throw error;
    }
    const saved = await file.finish(`${episodioFileName(episodio.number)}.${extension}`, sizeBytes);
    // Terminó, o hay que empezar de cero.
    archivo?.forget();
    if (saved?.sizeBytes !== sizeBytes) throw new DescargaError("incomplete");
    return { ...saved, desde: { sitio, slug, videoServer: name } };
  }

  /** Termina uno que ya había llegado entero cuando se cerró la app: sin pedir nada a nadie. */
  async function finishLeft(
    { open, totalBytes, extension, sitio, servidor: name, playerUrl }: Parcial & LeftVideo,
    slug: string,
  ) {
    progreso.videoServer = name;
    const video = { file: await open(), sizeBytes: totalBytes, extension };
    return finish(video, { sitio, slug, name, playerUrl, sizeBytes: null, tab: null });
  }

  /** Busca el mejor enlace que quede y lo baja. */
  async function download(root: Root, left: (Parcial & LeftVideo) | null): Promise<VideoGuardado> {
    // Si se apagó el Sitio de lo que se iba a retomar, no se vuelve a abrir.
    const isActivo = ({ sitio }: { sitio: SitioId }) => activos.some(({ id }) => id === sitio);
    const best = memoria.best && isActivo(memoria.best) ? memoria.best : null;
    const isLeft = (servidor: Servidor) => left !== null && isServidorOf(servidor, left);
    const resume =
      left && !left.isExhausted && isActivo(left)
        ? { sitio: left.sitio, isIt: isLeft }
        : best && { sitio: best.sitio, isIt: (one: Servidor) => isSameServidor(one, best) };
    const search = searchEnlaces({
      activos,
      open: enSitios.open,
      resolve: enSitios.resolve,
      measure,
      canUse: ({ kind }) => transports[kind] !== undefined,
      signal,
      onTry(group, conMenos) {
        const [first] = group;
        if (!first) return;
        const { sitio } = first;
        const principal = enSitios.whatPrincipalGave(sitio, conMenos);
        const servidores = [...new Set(group.map(({ name }) => name))];
        onStage({ name: "resolving", probando: { sitio, servidores, principal } });
      },
      resume,
      hasRetries: (fuente, isSilent = false) =>
        memoria.reintentos.isLeft(
          fuente,
          isSilent ? Math.min(maxSilentRetries, maxRetries) : maxRetries,
        ),
      onRetry: (fuentes) => {
        fallaron = fuentes;
      },
      hasInternet: dependencies.hasInternet,
      longestOnPc: () => findLongest(root),
    });
    for (let found = await search.best(); found; found = await search.best()) {
      signal.throwIfAborted();
      const { servidor } = found;
      const isOwn = isLeft(servidor) && servidor.sitio === left?.sitio;
      const own = isOwn ? left : null;
      progreso.videoServer = servidor.name;
      try {
        return await save(root, found, own);
      } catch (error) {
        if (error instanceof DefectiveVideoError) memoria.defective.push(servidor);
        if (error instanceof TransientEnlaceError && !isDiscarded(memoria, servidor)) {
          memoria.best = servidor;
          await search.failed(error);
        } else if (error instanceof TransientEnlaceError || error instanceof UnusableEnlaceError) {
          memoria.best = null;
        } else throw error;
        // Sin el enlace, que puede llevar tokens.
        console.warn(`${servidor.name} no sirve: ${error.message}`);
      }
    }
    signal.throwIfAborted();
    throw new DescargaError(enSitios.reasonOfNothing());
  }

  return {
    progreso,
    enSitios,

    /**
     * Falló: gasta un reintento de lo que lo hizo fallar. Devuelve cuál es, desde el 1, o `null` si ya no
     * quedan.
     */
    spendRetry(): number | null {
      const retry = memoria.reintentos.use(fallaron, maxRetries);
      if (retry === null) archivo?.exhaust();
      return retry;
    },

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
        return { path, sizeBytes, desde: null };
      }
      const left = await findLeft(root);
      return left?.completo ? finishLeft(left, left.completo.slug) : download(root, left);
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

/** Si el Sitio dice cuánto pesa el Episodio, algo que pese muchísimo menos no lo es. */
function assertSize({ sizeBytes }: ServidorDeSitio, bytes: number) {
  if (bytes < (sizeBytes ?? 0) * minSizeRatio) {
    throw new UnusableEnlaceError("Pesa muy poco para ser el Episodio");
  }
}

/** Antes de bajar nada, comprueba que lo que ya hay se pueda reemplazar: que lo creara la app. */
async function assertReplaceable(root: Root, folder: string, files: DiskFile[]) {
  const [first] = files;
  const own = await Promise.all(files.map(({ name }) => root.isOwn(folder, name)));
  if (first && !own.includes(true)) throw new DiskError("foreign-file", first.path);
}
