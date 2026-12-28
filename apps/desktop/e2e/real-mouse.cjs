// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { app } = require("electron");

/**
 * En la CI de Linux las ventanas de dos tests están una sobre otra, y el puntero de Xvfb, quieto en el centro de
 * la pantalla. Cuando un test cierra la suya, el puntero entra en la del otro y se queda sobre la fila de los
 * Animes nuevos, que espera mientras el Usuario tiene ahí el ratón. Con esto las ventanas no reciben el del
 * sistema; el de Playwright llega por dentro, y sigue funcionando.
 */
if (process.platform === "linux") {
  app.on("browser-window-created", (_event, window) => window.setIgnoreMouseEvents(true));
}
