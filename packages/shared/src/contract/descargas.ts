import { z } from "zod";
import { animeSlug, episodioNumber } from "./catalogo.ts";

/**
 * `GET`: las Descargas que le tocan al Dispositivo que hace la petición, que son sus Episodios
 * atrasados y lo que se pidió a mano. Vacía si no descarga. `POST`: registra cómo terminó una; repetirlo no la registra dos veces.
 */
export const descargasPath = "/descargas";

/** Los Episodios de un Anime que un Dispositivo tiene que descargar. */
export const animeEnCola = z.object({
  slug: animeSlug,
  title: z.string(),
  /** `null` si ya no lo sigue, y solo toca lo que se pidió a mano. */
  startEpisodio: z.number().nullable(),
  /** De menor a mayor, y nunca vacía. */
  episodios: z.array(episodioNumber).min(1),
});
export type AnimeEnCola = z.infer<typeof animeEnCola>;

/** La cola de un Dispositivo, en orden: Anime por Anime, y de cada uno, lo más antiguo primero. */
export const cola = z.array(animeEnCola);

/** Cómo terminó una Descarga: exitosa, fallida o cancelada. Lo demás es local del Dispositivo. */
export const descargaResult = z.enum(["completed", "failed", "cancelled"]);
export type DescargaResult = z.infer<typeof descargaResult>;

/** Por qué terminó así. El primero es de una exitosa que no hizo falta bajar; los demás, fallos. */
export const descargaReason = z.enum([
  "already-on-disk",
  /** Ningún Servidor de video dio un Enlace directo que sirva. */
  "no-link",
  "network",
  "jkanime-unresponsive",
  "jkanime-changed",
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

/** Qué se pide: `retry` es "Reintentar" una fallida o una cancelada. */
export const solicitudKind = z.enum(["retry"]);
export type SolicitudKind = z.infer<typeof solicitudKind>;

export const solicitud = z.object({
  slug: animeSlug,
  number: episodioNumber,
  kind: solicitudKind,
});
export type Solicitud = z.infer<typeof solicitud>;

/** Una Descarga que terminó, como la cuenta su Dispositivo. */
export const descargaReport = z.object({
  slug: animeSlug,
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
