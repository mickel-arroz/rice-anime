import { resolve } from "node:path";

/**
 * Las versiones a las que se actualiza en la prueba, mayores que cualquiera de verdad. Una AppImage no se
 * puede modificar para que busque en otro sitio, así que hacen falta dos: una se actualiza a la otra.
 */
export const testVersions = ["999.0.0", "999.0.1"] as const;

/** Donde la prueba publica la nueva: en la misma máquina. */
export const testFeedPort = 47_321;
export const testFeedUrl = `http://127.0.0.1:${testFeedPort}`;

export const testVersionDir = (version: string) =>
  resolve(import.meta.dirname, "../dist-actualizacion", version);
