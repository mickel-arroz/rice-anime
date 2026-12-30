import { z } from "zod";
import { dispositivoNameMax } from "../constants/sesion.ts";
import type { SitioActivo } from "./sitios-activos.ts";

/**
 * `PUT`: registra el Dispositivo que hace la petición, o actualiza sus datos si ya existe. La app lo repite para
 * comprobar la sesión, y por eso la respuesta trae también los Sitios activos.
 */
export const currentDispositivoPath = "/dispositivo";
/** `PUT`: activa o desactiva "Esta PC descarga episodios" en el Dispositivo que hace la petición. */
export const currentDownloadsPath = `${currentDispositivoPath}/descarga`;

/** `GET`: los Dispositivos del Usuario; primero el que pregunta y después el visto más recientemente. */
export const dispositivosPath = "/dispositivos";
/**
 * `PATCH`: cambia el nombre de ese Dispositivo. `DELETE`: lo desvincula; responde 409 si es el que
 * hace la petición.
 */
export const dispositivoPath = (id: string) => `${dispositivosPath}/${id}`;

/**
 * Cabecera con el id de la instalación. Va en toda petición autenticada: la API actualiza con ella
 * la última vez visto del Dispositivo.
 */
export const dispositivoIdHeader = "x-dispositivo-id";

export const dispositivoId = z.uuid();

/** Lo que el Dispositivo cuenta de sí mismo al registrarse. */
export const dispositivoRegistration = z.object({
  /** Con el que empieza. Después lo cambia el Usuario, y registrarse otra vez no lo toca. */
  name: z.string().trim().min(1).max(255),
  /** Sistema operativo, como se muestra: "Windows 11". */
  os: z.string().trim().min(1).max(100),
});
export type DispositivoRegistration = z.infer<typeof dispositivoRegistration>;

export const dispositivoRename = z.object({
  name: z.string().trim().min(1).max(dispositivoNameMax),
});
export type DispositivoRename = z.infer<typeof dispositivoRename>;

/**
 * Cuerpo del 401 que recibe un Dispositivo desvinculado. Su id ya no sirve: para volver a entrar hace
 * falta otro. Cualquier otro 401 es solo una sesión que ya no vale.
 */
export const dispositivoUnlinked = z.object({ reason: z.literal("Dispositivo desvinculado") });
export type DispositivoUnlinked = z.infer<typeof dispositivoUnlinked>;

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

/**
 * Lo que recibe al registrarse. La lista se lee aparte, con `readSitiosActivos`: que venga dañada no impide entrar, y
 * una API anterior no la manda.
 */
export const dispositivoRegistrado = dispositivo.extend({ sitiosActivos: z.unknown().optional() });
/** Lo que manda la API: los Sitios que se usan, por prioridad, de los que conoce esa versión de la app. */
export type DispositivoRegistrado = Dispositivo & { sitiosActivos: SitioActivo[] };

/** Un Dispositivo, visto desde el que hace la petición. */
export const dispositivoVinculado = dispositivo.extend({
  /** Dispositivo activo: habló con la API en las últimas 24 horas. Lo calcula la API. */
  active: z.boolean(),
  /** Es el que hace la petición. */
  current: z.boolean(),
});
export type DispositivoVinculado = z.infer<typeof dispositivoVinculado>;

export const dispositivosVinculados = z.array(dispositivoVinculado);
