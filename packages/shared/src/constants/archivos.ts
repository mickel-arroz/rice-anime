import { kib } from "./unidades.ts";

/**
 * Cuántas operaciones de archivos hay a la vez. Node las hace en cuatro hilos, los mismos en los que busca los
 * nombres de internet, hasta dos a la vez: así esos dos siempre están libres, aunque el disco no responda.
 */
export const maxFileOperations = 2;
/** Lo que se lee de un archivo de una vez. */
export const readBlockBytes = 64 * kib;
