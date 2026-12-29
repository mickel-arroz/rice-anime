import { dayMs, mib, minuteMs, secondMs } from "./unidades.ts";

/** Lo que vale el código de un solo uso con el que la app termina el login. */
export const loginCodeLifetimeMs = minuteMs;
/** Lo que tiene que medir, como poco, el secreto con el que la API firma las sesiones. */
export const minAuthSecretLength = 32;

/**
 * Cada cuánto se comprueba la sesión. El plan gratuito de Workers da 100.000 peticiones al día para
 * todos los Dispositivos. Cada comprobación es además una Sincronización, y son seis: la sesión, los
 * Seguimientos, los Vistos, los Animes nuevos, los Dispositivos y lo que le toca a este, que puede ser algo
 * pedido a mano. A este ritmo, uno que nunca se apaga gasta unas 600, y unas pocas más por la Revisión y por
 * cada Descarga.
 */
export const sessionCheckMs = 15 * minuteMs;
/** Lo que se espera tras un fallo antes de intentarlo otra vez. Solo si también falla se dice "Sin conexión". */
export const sessionSecondTryMs = 2 * secondMs;
/** Si la API no respondió, se prueba más seguido, para recuperarse pronto. */
export const sessionRetryMs = minuteMs;
/** Volver a la ventana muchas veces seguidas no repite la comprobación. */
export const sessionFocusGapMs = minuteMs;
/** Cada cuánto se mira si ya toca. No gasta peticiones. */
export const sessionTickMs = 10 * secondMs;
/** Las veces que se insiste en borrar la sesión guardada, si otro programa tiene abierto el archivo. */
export const maxSessionDeleteRetries = 3;

/** Lo que puede pesar la foto del Usuario. */
export const maxPhotoBytes = mib;

/** Un Dispositivo está activo si habló con la API hace menos de esto. */
export const dispositivoActiveMs = dayMs;
/** Lo más largo que puede ser el nombre que elige el Usuario. */
export const dispositivoNameMax = 40;
