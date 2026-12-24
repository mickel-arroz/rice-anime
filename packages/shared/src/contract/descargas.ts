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
  /** De ellos, los que ya habían bajado bien: se pidió volver a descargarlos. */
  again: z.array(episodioNumber).default([]),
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
  /** jkanime siguió pidiendo la Verificación anti-bots en sus reproductores, y los demás no sirvieron. */
  "jkanime-verification",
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
 * descargar" una exitosa.
 */
export const solicitudKind = z.enum(["retry", "redownload"]);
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

/**
 * `GET`: cómo terminó la última Descarga de cada Episodio de un Anime en ese Dispositivo. Si no fue
 * exitosa pero antes hubo una, van las dos.
 */
export const animeDescargasPath = (slug: string) => `${descargasPath}/${slug}`;

export const descargaRegistrada = descargaReport
  .pick({ number: true, result: true, reason: true, attempts: true, sizeBytes: true })
  .extend({
    /** Según el reloj de la API. */
    finishedAt: z.iso.datetime(),
  });
export type DescargaRegistrada = z.infer<typeof descargaRegistrada>;

/** De menor a mayor y, de un Episodio, de la más antigua a la más reciente. Los Episodios sin ninguna Descarga terminada no están. */
export const animeDescargas = z.array(descargaRegistrada);
