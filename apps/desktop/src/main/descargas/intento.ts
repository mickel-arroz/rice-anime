import {
  type FichaRef,
  maxDefective,
  minSizeRatio,
  type SitioId,
  sitioPrincipal,
  sitioReasons,
  sitios as todosLosSitios,
} from "@rice-anime/shared";
import type {
  DescargaStage,
  EpisodioDescarga,
  EpisodioRef,
  FalloReason,
  Origen,
  SavedVideo,
  SitioMirado,
} from "../../shared/descargas.ts";
import type { SitioReading } from "../../shared/sitios.ts";
import { DiskError, type DiskFile, type PartialFile, type Root } from "../file-guard.ts";
import { type Servidor, type ServidoresLeidos, servidorKey } from "../sitios/adapter.ts";
import type { Measure } from "./calidad.ts";
import type { Carpetas } from "./carpetas.ts";
import {
  type Apertura,
  type EnlaceDirecto,
  type FoundEnlace,
  type ResolveEnlaces,
  type ServidorDeSitio,
  searchEnlaces,
  VerificationNeededError,
} from "./enlaces.ts";
import { episodioFileName, episodioOfFile } from "./nombres.ts";
import { isServidorOf, type Parcial, type ParcialDeArchivo, type Parciales } from "./parciales.ts";
import { createReintentos, type Fuente, type Reintentos } from "./reintentos.ts";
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
  /** Se sabe que falla todo él, y no una sola página: no vale la pena insistir. */
  isDown(): boolean;
  resolve: ResolveEnlaces;
}

/** Qué Ficha tiene el Anime de un Episodio en un Sitio. */
export type FichaEnSitio =
  | { status: "found"; ficha: FichaRef }
  /** Ese Anime no está ahí. */
  | { status: "missing" }
  /** Hay varias parecidas: la elige el Usuario. */
  | { status: "unclear" }
  /** Para buscarla hace falta pasar la Verificación anti-bots. */
  | { status: "verification" }
  /** No se entendió la página en la que se busca. */
  | { status: "changed" };

/** La busca si hace falta. Falla con `TransientEnlaceError` si puede ser solo por ahora. */
export type FindFicha = (
  episodio: EpisodioRef,
  sitio: SitioId,
  signal: AbortSignal,
) => Promise<FichaEnSitio>;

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
  best: ServidorDeSitio | null;
  /** Ya se pasó la verificación que pedían los reproductores de un Sitio. */
  hasVerified: boolean;
  /** Los que dieron un video con un trozo de menos, una vez por cada una. A la segunda se descartan. */
  defective: ServidorDeSitio[];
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

/** La página de un Episodio no respondió. Puede ser solo ella, y solo por ahora. */
export class SitioUnresponsiveError extends TransientEnlaceError {
  override name = "SitioUnresponsiveError";
}

/** Lo que se va sabiendo de un intento, para explicar cómo terminó. */
export interface Progreso {
  /** La ruta de la carpeta del Anime. */
  folder: string | null;
  /** Qué se encontró en cada Sitio que se miró. */
  sitios: Map<SitioId, Omit<SitioMirado, "sitio">>;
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
  const { carpetas, parciales, sitios, measure, transports } = dependencies;
  const progreso: Progreso = {
    folder: null,
    sitios: new Map(),
    videoServer: null,
    neededBytes: null,
  };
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

  /** Las Fichas en las que se está buscando el Episodio. */
  const fichas = new Map<SitioId, FichaRef>();

  /** Mira qué hay del Episodio en un Sitio. */
  async function open(sitio: SitioId): Promise<Apertura> {
    const close = (found: SitioMirado["found"]): Apertura => {
      progreso.sitios.set(sitio, { found, servidores: 0 });
      return { status: "closed" };
    };
    const block = (name: "verification" | "choose"): Apertura => ({
      status: "blocked",
      espera: { cause: { name, sitio }, url: null },
    });

    const encontrada = await findFicha(episodio, sitio, signal).catch((error: unknown) => {
      // Sin decir que fue este, se culparía al de la Ficha del Episodio.
      if (error instanceof SitioUnresponsiveError) close("unresponsive");
      throw error;
    });
    signal.throwIfAborted();
    if (encontrada.status === "unclear") return block("choose");
    if (encontrada.status === "verification") return block("verification");
    if (encontrada.status !== "found") return close(encontrada.status);
    const { ficha } = encontrada;
    fichas.set(sitio, ficha);
    const { number } = episodio;
    const reading = await sitios[sitio].readServidores({ ...ficha, number }, signal);
    signal.throwIfAborted();
    switch (reading.status) {
      case "read": {
        const { value } = reading;
        if (value === "dubbed-only") return close(value);
        if (value.length === 0) return close("missing");
        progreso.sitios.set(sitio, { found: "servidores", servidores: value.length });
        const servidores = value.map((servidor) => ({ ...servidor, sitio }));
        return { status: "open", servidores: servidores.filter((one) => !isDiscarded(one)) };
      }
      case "verification":
        return block("verification");
      case "changed":
        return close("changed");
      default: {
        const closed = close("unresponsive");
        if (sitios[sitio].isDown()) return closed;
        throw new SitioUnresponsiveError("La página del Episodio no responde");
      }
    }
  }

  const isDiscarded = (servidor: ServidorDeSitio) =>
    memoria.defective.filter((one) => isSameServidor(one, servidor)).length >= maxDefective;

  /** Por qué no hay ningún enlace, según lo que se vio en cada Sitio. */
  function reasonOfNothing(): FalloReason {
    const seen = [...progreso.sitios.values()].map(({ found }) => found);
    // Lo que puede cambiar solo va antes que lo que no.
    if (seen.includes("verification")) return sitioReasons.verification;
    if (seen.includes("unresponsive")) return sitioReasons.unresponsive;
    if (seen.includes("changed")) return sitioReasons.changed;
    if (seen.includes("servidores")) return "no-link";
    return seen.includes("dubbed-only") ? "dubbed-only" : "no-link";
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
    const assertSize = (bytes: number) => {
      if (bytes < (servidor.sizeBytes ?? 0) * minSizeRatio) {
        throw new UnusableEnlaceError("Pesa muy poco para ser el Episodio");
      }
    };
    let resumed: Extract<DescargaStage, { name: "downloading" }>["resumed"] = null;
    const origen: Origen = { sitio: servidor.sitio, videoServer: servidor.name };

    const { file, sizeBytes, extension } = await transport(enlace, {
      signal,
      waitForInternet,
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
        if (totalBytes !== null) assertSize(totalBytes);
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
    archivo?.forget();
    if (saved?.sizeBytes !== sizeBytes) throw new DescargaError("incomplete");
    return saved;
  }

  /** Busca el mejor enlace que quede y lo baja. */
  async function download(root: Root, left: (Parcial & LeftVideo) | null): Promise<VideoGuardado> {
    const { best } = memoria;
    const isLeft = (servidor: Servidor) => left !== null && isServidorOf(servidor, left);
    const resume =
      left && !left.isExhausted
        ? { sitio: left.sitio, isIt: isLeft }
        : best && { sitio: best.sitio, isIt: (one: Servidor) => isSameServidor(one, best) };
    /** Ya se pasó: si un reproductor la vuelve a pedir, se sigue sin él, para no pedirla sin fin. */
    const skipIfAsks = (sitio: SitioId) => async (enlace: Promise<EnlaceDirecto | null>) => {
      try {
        return await enlace;
      } catch (error) {
        if (!(error instanceof VerificationNeededError) || !memoria.hasVerified) throw error;
        const seen = progreso.sitios.get(sitio);
        progreso.sitios.set(sitio, { servidores: 0, ...seen, found: "verification" });
        return null;
      }
    };
    const search = searchEnlaces({
      open,
      resolve(group, stopped) {
        const [first] = group;
        const ficha = first && fichas.get(first.sitio);
        if (!ficha) return [];
        const { number } = episodio;
        const enlaces = sitios[ficha.sitio].resolve({ ...ficha, number }, group, stopped);
        return enlaces.map(skipIfAsks(ficha.sitio));
      },
      measure,
      canUse: ({ kind }) => transports[kind] !== undefined,
      signal,
      onTry(group, hasLower) {
        const [first] = group;
        if (!first) return;
        const { sitio } = first;
        const isRespaldo = sitio !== sitioPrincipal.id && fichas.has(sitioPrincipal.id);
        const principal = isRespaldo ? (hasLower ? "lower" : "nothing") : null;
        const servidores = [...new Set(group.map(({ name }) => name))];
        onStage({ name: "resolving", probando: { sitio, servidores, principal } });
      },
      resume,
      hasRetries: (fuente) => memoria.reintentos.isLeft(fuente, maxRetries),
      onRetry: (fuentes) => {
        fallaron = fuentes;
      },
      hasInternet: dependencies.hasInternet,
    });
    for (let found = await search.best(); found; found = await search.best()) {
      signal.throwIfAborted();
      const { servidor } = found;
      const isOwn = isLeft(servidor) && servidor.sitio === left?.sitio;
      const own = isOwn ? left : null;
      progreso.videoServer = servidor.name;
      try {
        const saved = await save(root, found, own);
        const ficha = fichas.get(servidor.sitio) ?? episodio;
        const desde = { sitio: ficha.sitio, slug: ficha.slug, videoServer: servidor.name };
        return { ...saved, desde };
      } catch (error) {
        if (error instanceof DefectiveVideoError) memoria.defective.push(servidor);
        if (error instanceof TransientEnlaceError && !isDiscarded(servidor)) {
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
    throw new DescargaError(reasonOfNothing());
  }

  return {
    progreso,

    /** Los Sitios que se miraron, en el orden en que se usan. */
    getMirados: (): SitioMirado[] =>
      todosLosSitios.flatMap(({ id }) => {
        const mirado = progreso.sitios.get(id);
        return mirado ? [{ sitio: id, ...mirado }] : [];
      }),

    /**
     * Falló: gasta un reintento de lo que lo hizo fallar. Devuelve cuál es, desde el 1, o `null` si ya no
     * quedan.
     */
    spendRetry(): number | null {
      const retry = memoria.reintentos.use(fallaron, maxRetries);
      if (retry === null) archivo?.exhaust();
      return retry;
    },

    /** ¿Se encontró su Anime en ese Sitio, tenga o no el Episodio? */
    hasFichaIn: (sitio: SitioId) => fichas.has(sitio),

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
      return download(root, await findLeft(root));
    },
  };
}

const isSameServidor = (a: Servidor, b: Servidor) =>
  servidorKey(a.name) === servidorKey(b.name) && a.playerUrl === b.playerUrl;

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
