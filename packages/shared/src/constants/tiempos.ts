import { revisionStopMs } from "./revision.ts";
import { dayMs, mib, minuteMs, secondMs } from "./unidades.ts";

/*
 * Lo que la app espera a lo demás, y cada cuánto mira algo. Los tiempos propios de la Revisión, la
 * sesión y las Descargas están en su módulo.
 */

/** Lo que la API de una PC espera a que otro proceso termine de escribir en la misma base, como la siembra. */
export const dbBusyTimeoutMs = 5 * secondMs;
/** Lo que se espera una respuesta de la API. */
export const apiTimeoutMs = 5 * secondMs;
/** Lo que se espera la foto del Usuario. */
export const photoTimeoutMs = 5 * secondMs;
/** Lo que se espera a saber si hay internet. */
export const internetTimeoutMs = 8 * secondMs;
/** Lo que se espera una página de un Sitio. Una larga, con sus anuncios, tarda unos 7 s; su HTML llega bastante antes. */
export const pageTimeoutMs = 30 * secondMs;
/** Para cada dato que pide una página ya abierta. */
export const postTimeoutMs = 15 * secondMs;
/** Además del límite de la página, por si navegó y su respuesta ya no va a llegar. */
export const lostPostTimeoutMs = postTimeoutMs + secondMs;

/** Lo que lleva elegida una candidata antes de leerla: al recorrerlas con las flechas no se visita cada una. */
export const candidataReadDelayMs = secondMs;

/** Lo que descansa un Sitio que falló antes de volver a probarlo, para no esperar el fallo cada vez. */
export const sitioRetryMs = 15 * minuteMs;
/**
 * Lo que se espera a su inicio para saber si falla todo él, cuando ya falló una búsqueda del Usuario: antes
 * de seguir en el otro Sitio ya esperó a esa.
 */
export const sitioConfirmMs = 10 * secondMs;
/** Cada cuánto se mira si ya toca. No gasta peticiones. */
export const sitioTickMs = 10 * secondMs;

/** Lo que se espera antes de notificar una verificación, para contar a los Episodios que la necesitan. */
export const verificationNoticeMs = secondMs;

/** Lo que se espera, como mucho, a que todo se detenga al salir. Más que a soltar el candado de la Revisión. */
export const quitTimeoutMs = revisionStopMs + secondMs;

/** Lo que se espera a que el escritorio diga si tiene bandeja. */
export const trayTimeoutMs = 2 * secondMs;
/** Al iniciar la sesión en Linux, el escritorio puede tardar en tener lista la bandeja. */
export const trayTries = 30;
export const trayRetryMs = secondMs;

/** Cada cuánto se busca sola una versión nueva, sin contar la de al abrir. */
export const updateEveryMs = dayMs;
/** Se mira el reloj a menudo: con la computadora suspendida, un temporizador de 24 horas no avanza. */
export const updateTickMs = 15 * minuteMs;
/** Lo que se espera a saber si hay otra. Sin un límite, una conexión colgada impediría buscar más. */
export const updateCheckTimeoutMs = minuteMs;
/** Lo que puede pasar sin que llegue nada mientras se baja. */
export const updateStallMs = 2 * minuteMs;

/** Cada cuánto se anotan la CPU y la memoria en el registro local. */
export const registroLocalEveryMs = minuteMs;
/** Lo que puede ocupar ese registro. Con seis procesos, un minuto son unos 330 bytes: entre 8 y 17 días. */
export const registroLocalMaxBytes = 8 * mib;

/** Cada cuánto se pone al día lo que la ventana dice de la hora: "hace 4 min". */
export const clockTickMs = 30 * secondMs;
/** Lo mismo, para una cuenta atrás. */
export const countdownTickMs = secondMs;
