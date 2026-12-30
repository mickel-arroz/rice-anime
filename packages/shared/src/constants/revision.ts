import { dayMs, hourMs, minuteMs, secondMs } from "./unidades.ts";

/** Lo que tiene que pasar desde la última Revisión completada. */
export const revisionIntervalMs = 4 * hourMs;
/** Lo mismo, para la que pide el Usuario con "Revisar ahora". */
export const revisionManualMs = 15 * minuteMs;
/** Lo que leyó una Revisión cancelada vale un rato: la que la retome no vuelve a visitarlo. */
export const revisionResumeMs = hourMs;
/** Lo que dura el candado sin subir nada: si el Dispositivo se apaga, otro puede seguir después. */
export const revisionLockMs = 30 * minuteMs;
/** Lo que se espera a que el Usuario pase la verificación. Mientras, nada renueva el candado. */
export const revisionVerificationMs = revisionLockMs / 3;

/** Cuando ya toca una Revisión, cada cuánto se intenta. */
export const revisionCheckMs = 15 * minuteMs;
/** Con otro Dispositivo revisando, cada cuánto se mira si ya terminó. */
export const revisionFollowMs = minuteMs;
/** Cada cuánto se mira si ya toca alguna de las dos. No gasta peticiones. */
export const revisionTickMs = 10 * secondMs;
/** Entre una página de un Sitio y la siguiente. */
export const revisionPauseMs = 4 * secondMs;
/** Si falla un Sitio, o la API, con lo que faltó de una Revisión, lo que se espera para repetirlo. Cada vez, el doble. */
export const revisionRetryMs = minuteMs;
/** Lo que se espera, como mucho, entre una vez y otra. */
export const revisionMaxRetryMs = 15 * minuteMs;
/** Con lo que faltó esperando a que vuelva internet, cada cuánto se mira si ya hay. */
export const revisionInternetMs = 30 * secondMs;
/** Lo que la franja dice que una Revisión terminó. */
export const revisionDoneMs = minuteMs;
/** Lo que puede retrasar cerrar la sesión o la app para soltar el candado. */
export const revisionStopMs = 2 * secondMs;

/**
 * Lo que se espera a que publique un Episodio que ya toca el primer Sitio activo que tiene el Anime, antes de buscarlo en
 * los que van después.
 */
export const atrasoMs = 2 * dayMs;
