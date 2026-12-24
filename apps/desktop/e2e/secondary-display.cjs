// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { app, screen } = require("electron");

/**
 * Con más de una pantalla, las ventanas de los tests salen en una secundaria, para no estorbar a
 * quien los corre. Con una sola no cambia nada.
 */
app.on("browser-window-created", (_event, window) => {
  const primary = screen.getPrimaryDisplay();
  const secondary = screen.getAllDisplays().find(({ id }) => id !== primary.id);
  if (!secondary) return;
  const { x, y, width, height } = secondary.workArea;
  const size = window.getBounds();
  const bounds = {
    x: x + Math.max(0, Math.round((width - size.width) / 2)),
    y: y + Math.max(0, Math.round((height - size.height) / 2)),
    width: size.width,
    height: size.height,
  };
  window.setBounds(bounds);
  // Al pasar a una pantalla con otra escala, Windows cambia el tamaño: ya en ella, se repite.
  window.setBounds(bounds);
});
