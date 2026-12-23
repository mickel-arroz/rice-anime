import { renameSync, writeFileSync } from "node:fs";

/**
 * Reemplaza un archivo de una vez, para no dejarlo a medias si la app se cierra. Solo lo puede
 * leer su dueño. Es síncrono para que dos guardados seguidos no se pisen; los archivos son mínimos.
 */
export function replaceFile(file: string, data: string | Buffer) {
  const partial = `${file}.tmp`;
  writeFileSync(partial, data, { mode: 0o600 });
  renameSync(partial, file);
}
