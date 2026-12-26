// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { appendFileSync } = require("node:fs");
const { dialog } = require("electron");

/**
 * Una excepción que nadie captura en el proceso principal abriría un diálogo de Electron, que
 * detiene la app y sale en la pantalla de quien corre los tests. Aquí se escribe en stderr y en el
 * archivo con el que `fixtures.ts` hace fallar el test.
 */
function report(error) {
  const text = `${error?.stack ?? error}\n`;
  process.stderr.write(`Excepción sin capturar en el proceso principal: ${text}`);
  appendFileSync(process.env.RICE_ANIME_UNCAUGHT_FILE, text);
}

// Con alguien escuchando, Electron ya no abre el suyo.
process.on("uncaughtException", report);
dialog.showErrorBox = (title, content) => report(new Error(`${title}: ${content}`));
