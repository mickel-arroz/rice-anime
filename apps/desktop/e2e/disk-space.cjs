// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const fs = require("node:fs/promises");
const { syncBuiltinESMExports } = require("node:module");

/**
 * El espacio libre que ve la app. Con el de verdad, en una computadora con el disco casi lleno ninguna
 * Descarga empezaría: aquí sobra, y el test lo cambia en `disk`.
 */
const disk = { freeBytes: 500 * 1024 ** 3 };
globalThis.disk = disk;

fs.statfs = async () => ({ bavail: disk.freeBytes, bsize: 1 });
syncBuiltinESMExports();
