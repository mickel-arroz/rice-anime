// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const fs = require("node:fs/promises");
const { syncBuiltinESMExports } = require("node:module");

/**
 * El disco que ve la app. Con el espacio libre de verdad, en una computadora con el disco casi lleno ninguna
 * Descarga empezaría: aquí sobra, y el test lo cambia en `disk`.
 */
const disk = {
  freeBytes: 500 * 1024 ** 3,
  /** Las veces que la app miró el espacio libre. */
  reads: 0,
  /** Lo que dicen las siguientes lecturas, en orden, y cuánto tardan: `{ freeBytes, delayMs }`. */
  next: [],
  /** Las operaciones que hizo con sus archivos, por su nombre. No cuenta las de un archivo ya abierto. */
  ops: {},
};
globalThis.disk = disk;

fs.statfs = async () => {
  disk.reads++;
  const { freeBytes = disk.freeBytes, delayMs = 0 } = disk.next.shift() ?? {};
  if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  return { bavail: freeBytes, bsize: 1 };
};

for (const [name, real] of Object.entries(fs)) {
  if (typeof real !== "function") continue;
  fs[name] = (...args) => {
    disk.ops[name] = (disk.ops[name] ?? 0) + 1;
    return real(...args);
  };
}
syncBuiltinESMExports();
