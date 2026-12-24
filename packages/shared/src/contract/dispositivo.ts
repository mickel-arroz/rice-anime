import { z } from "zod";

/** `PUT`: registra el Dispositivo que hace la petición, o actualiza sus datos si ya existe. */
export const currentDispositivoPath = "/dispositivo";
/** `PUT`: activa o desactiva "Esta PC descarga episodios" en el Dispositivo que hace la petición. */
export const currentDownloadsPath = `${currentDispositivoPath}/descarga`;

/**
 * Cabecera con el id de la instalación. Va en toda petición autenticada: la API actualiza con ella
 * la última vez visto del Dispositivo.
 */
export const dispositivoIdHeader = "x-dispositivo-id";

export const dispositivoId = z.uuid();

/** Lo que el Dispositivo cuenta de sí mismo al registrarse. */
export const dispositivoRegistration = z.object({
  name: z.string().trim().min(1).max(255),
  /** Sistema operativo, como se muestra: "Windows 11". */
  os: z.string().trim().min(1).max(100),
});
export type DispositivoRegistration = z.infer<typeof dispositivoRegistration>;

export const downloadsRequest = z.object({ enabled: z.boolean() });
export type DownloadsRequest = z.infer<typeof downloadsRequest>;

export const dispositivo = z.object({
  id: dispositivoId,
  name: z.string(),
  os: z.string(),
  linkedAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  /** Desde cuándo es un Dispositivo descargador, o `null` si no descarga. */
  downloadsSince: z.iso.datetime().nullable(),
});
export type Dispositivo = z.infer<typeof dispositivo>;
