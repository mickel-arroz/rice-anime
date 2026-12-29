import type { OpenedRoot, OpenRoot } from "./descargar.ts";

/**
 * Lo que comparten los pasos de algo que se hace de una vez, como abrir un Detalle o Validar un Anime: la Carpeta
 * raíz se comprueba en el primero que la necesita, y a los demás les vale.
 */
export interface Operacion {
  opened?: Promise<OpenedRoot>;
}

/** La Carpeta raíz de esa operación. `isReused`: la abrió un paso anterior, y pudo desconectarse desde entonces. */
export async function openIn(operacion: Operacion, openRoot: OpenRoot) {
  const isReused = operacion.opened !== undefined;
  operacion.opened ??= openRoot();
  return { opened: await operacion.opened, isReused };
}
