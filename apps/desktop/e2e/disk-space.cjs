// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const fs = require("node:fs/promises");
const { syncBuiltinESMExports } = require("node:module");

/**
 * El espacio libre que ve la app. Con el de verdad, en una computadora con el disco casi lleno ninguna
 * Descarga empezaría: aquí sobra, y el test lo cambia en `disk`. `reads` son las veces que lo miró.
 */
const disk = { freeBytes: 500 * 1024 ** 3, reads: 0 };
globalThis.disk = disk;

fs.statfs = async () => {
  disk.reads++;
  return { bavail: disk.freeBytes, bsize: 1 };
};
syncBuiltinESMExports();
