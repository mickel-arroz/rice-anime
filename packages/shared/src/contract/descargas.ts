import { z } from "zod";
import { maxDescargasPerReport, maxSueltosPerRequest } from "../constants/descargas.ts";
import {
  episodioNumber,
  type FichaParams,
  fichaAnterior,
  fichaParamsPath,
  fichaRef,
} from "./catalogo.ts";
import { dispositivoId } from "./dispositivo.ts";

/**
 * `GET`: las Descargas que le tocan al Dispositivo que hace la petición, que son sus Episodios
 * atrasados, si es un Dispositivo descargador, y lo que se pidió a mano, lo sea o no. `POST`: registra
 * cómo terminó una; repetirlo no la registra dos veces.
 */
export const descargasPath = "/descargas";

/** Un Episodio que un Dispositivo tiene que descargar. */
export const episodioEnCola = z.object({
  number: episodioNumber,
  /** Ya había bajado bien: se pidió volver a descargarlo. */
  isAgain: z.boolean(),
  /** Se pidió a mano: toca aunque el Dispositivo no sea descargador. */
  isRequested: z.boolean(),
  /**
   * Desde cuándo se puede bajar, si acaba de publicarse. `null` es que ya, y siempre lo es en lo que se pidió a
   * mano. Una cola guardada por una versión anterior no lo trae.
   */
  readyAt: z.iso.datetime().nullable().default(null),
});
export type EpisodioEnCola = z.infer<typeof episodioEnCola>;

/** Los Episodios de una Ficha que un Dispositivo tiene que descargar. */
export const animeEnCola = fichaRef.extend({
  /** Todas las de su Anime, en el orden de los Sitios. */
  fichas: z.array(fichaRef).min(1),
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores: z.array(fichaAnterior).optional(),
  /** El del Anime: el de la primera de esas Fichas. */
  title: z.string(),
  /** `null` si ya no lo sigue, y solo toca lo que se pidió a mano. */
  startEpisodio: z.number().nullable(),
  /** De menor a mayor, y nunca vacía. */
  episodios: z.array(episodioEnCola).min(1),
});
export type AnimeEnCola = z.infer<typeof animeEnCola>;

/**
 * La cola de un Dispositivo, en orden: Anime por Anime, y de cada uno, lo más antiguo primero. Un
 * Episodio está una sola vez, en el primer Sitio que lo tiene.
 */
export const cola = z.array(animeEnCola);

/** Cómo terminó una Descarga: exitosa, fallida o cancelada. Lo demás es local del Dispositivo. */
export const descargaResult = z.enum(["completed", "failed", "cancelled"]);
export type DescargaResult = z.infer<typeof descargaResult>;

/** Los motivos que son cosa de un Sitio. Su valor queda guardado. */
export const sitioReasons = {
  unresponsive: "sitio-unresponsive",
  changed: "sitio-changed",
  /** Siguió pidiendo la Verificación anti-bots en sus reproductores, y los demás no sirvieron. */
  verification: "sitio-verification",
} as const;

/** Por qué terminó así. El primero es de una exitosa que no hizo falta bajar; los demás, fallos. */
export const descargaReason = z.enum([
  "already-on-disk",
  /** Ningún Servidor de video dio un Enlace directo que sirva. */
  "no-link",
  /** El Sitio lo tiene, pero solo doblado, y esa versión nunca se baja. */
  "dubbed-only",
  "network",
  sitioReasons.unresponsive,
  sitioReasons.changed,
  sitioReasons.verification,
  /** El archivo no pesa lo que anunció el Servidor de video. */
  "incomplete",
  "not-writable",
  /** En su lugar hay un archivo que no creó la app. */
  "foreign-file",
  "path-too-long",
  "unknown",
]);
export type DescargaReason = z.infer<typeof descargaReason>;

/** `POST`: pide a mano una Descarga en el Dispositivo que hace la petición. */
export const solicitudesPath = `${descargasPath}/solicitudes`;

/**
 * Qué se pide: `retry` es "Reintentar" una fallida o una cancelada, y `redownload`, "Volver a
 * descargar" una exitosa. `download` es "Descargar también aquí" uno sin Descarga exitosa en ese
 * Dispositivo; vale para cualquiera del Catálogo, aunque no se siga su Anime.
 */
export const solicitudKind = z.enum(["retry", "redownload", "download"]);
export type SolicitudKind = z.infer<typeof solicitudKind>;

export const solicitud = fichaRef.extend({
  number: episodioNumber,
  kind: solicitudKind,
});
export type Solicitud = z.infer<typeof solicitud>;

/**
 * `POST`: "Descargar los que faltan aquí". Pide los Episodios no especiales de un Anime que el Usuario
 * sigue, desde el de inicio, que en ese Dispositivo no tienen una Descarga exitosa ni están en la cola.
 */
export const faltanPath = `${solicitudesPath}/faltan`;
export const faltanRequest = fichaRef;
export type FaltanRequest = z.infer<typeof faltanRequest>;

/**
 * `POST`: los Episodios sueltos que el Usuario elige de un Anime, lo siga o no. Los que ya están en la cola o no
 * están en el Catálogo se saltan. De los demás no mira qué pasó antes: no sabe si su archivo sigue en el disco.
 */
export const sueltosPath = `${solicitudesPath}/sueltos`;
export const sueltosRequest = fichaRef.extend({
  numbers: z.array(episodioNumber).min(1).max(maxSueltosPerRequest),
});
export type SueltosRequest = z.infer<typeof sueltosRequest>;

/** Una Descarga que terminó, como la cuenta su Dispositivo. La Ficha es de la que salió. */
export const descargaReport = fichaRef.extend({
  number: episodioNumber,
  result: descargaResult,
  reason: descargaReason.nullable(),
  /** El nombre del Servidor de video que se usó, si se llegó a usar alguno. */
  videoServer: z.string().min(1).max(50).nullable(),
  attempts: z.int().min(1).max(100),
  /** Lo que pesa el archivo, si se sabe. */
  sizeBytes: z.int().nonnegative().nullable(),
  /** Según el reloj del Dispositivo. Con el Episodio, dice de qué Descarga se trata. */
  startedAt: z.iso.datetime(),
});
export type DescargaReport = z.infer<typeof descargaReport>;

/**
 * `POST`: registra varias que terminaron, de la más antigua a la más reciente. Como con una sola, repetirlo no
 * las registra dos veces.
 */
export const descargasTerminadasPath = `${descargasPath}/terminadas`;
export const descargaReports = z.array(descargaReport).min(1).max(maxDescargasPerReport);
export const descargaReportsResult = z.object({
  /** El lugar en la lista de las que no se registraron: su Episodio no está en el Catálogo. */
  unknown: z.array(z.int()),
});
export type DescargaReportsResult = z.infer<typeof descargaReportsResult>;

/**
 * `GET`: cómo terminó la última Descarga de cada Episodio de un Anime en ese Dispositivo. Si no fue
 * exitosa pero antes hubo una, van las dos.
 */
export const animeDescargasPath = (ficha: FichaParams) =>
  `${descargasPath}/${fichaParamsPath(ficha)}`;

export const descargaRegistrada = descargaReport
  .pick({
    // De qué Ficha salió: puede ser de cualquiera de las de su Anime, también de una que se quitó.
    sitio: true,
    slug: true,
    number: true,
    result: true,
    reason: true,
    attempts: true,
    sizeBytes: true,
  })
  .extend({
    videoServer: descargaReport.shape.videoServer.optional(),
    /** Según el reloj de la API. */
    finishedAt: z.iso.datetime(),
  });
export type DescargaRegistrada = z.infer<typeof descargaRegistrada>;

/** De menor a mayor y, de un Episodio, de la más antigua a la más reciente. Los Episodios sin ninguna Descarga terminada no están. */
export const animeDescargas = z.array(descargaRegistrada);

/** `GET`: qué pasó con cada Episodio de un Anime en cada Dispositivo vinculado del Usuario. */
export const animeEnDispositivosPath = (ficha: FichaParams) =>
  `${animeDescargasPath(ficha)}/dispositivos`;

/** Lo de un Anime en un Dispositivo. */
export const animeEnDispositivo = z.object({
  dispositivoId,
  /**
   * De menor a mayor, y uno por Episodio: su última Descarga exitosa o, si nunca hubo una, la última que
   * terminó. Los Episodios sin ninguna no están.
   */
  episodios: z.array(descargaRegistrada.pick({ number: true, result: true, finishedAt: true })),
});
export type AnimeEnDispositivo = z.infer<typeof animeEnDispositivo>;

/** Los Dispositivos sin ninguna Descarga terminada de ese Anime no están. */
export const animeEnDispositivos = z.array(animeEnDispositivo);
