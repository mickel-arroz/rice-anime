// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { BrowserWindow } = require("electron");

/** Con `RICE_ANIME_NO_PAGE`, la ventana se abre sin su página: se ve qué hace la app sin que ella pida nada. */
if (process.env.RICE_ANIME_NO_PAGE) BrowserWindow.prototype.loadFile = async () => {};
