// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { app, screen } = require("electron");

/** Al probar a mano, las ventanas se abren en la pantalla de más a la izquierda, sin estorbar en las otras. */
function moveToLeftScreen(window) {
  if (window.isDestroyed()) return;
  const displays = screen.getAllDisplays();
  const { workArea } = displays.reduce((a, b) => (b.bounds.x < a.bounds.x ? b : a));
  const { width, height } = window.getBounds();
  const bounds = {
    x: Math.round(workArea.x + Math.max(0, workArea.width - width) / 2),
    y: Math.round(workArea.y + Math.max(0, workArea.height - height) / 2),
    width: Math.min(width, workArea.width),
    height: Math.min(height, workArea.height),
  };
  window.setBounds(bounds);
  // Al pasar a una pantalla con otra escala, Windows cambia el tamaño: ya en ella, se repite.
  window.setBounds(bounds);
}

app.on("browser-window-created", (_event, window) => moveToLeftScreen(window));
