// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { registerHooks } = require("node:module");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const electron = require("electron");

const { app, BrowserWindow, dialog, Notification, screen } = electron;

/**
 * Para no estorbar a quien corre los tests en su PC: las ventanas se abren de verdad, pero fuera de
 * todas las pantallas, sin quitar el foco del teclado y sin icono en la barra de tareas. En CI no
 * se carga.
 *
 * Como ninguna tiene el foco del sistema, aquí se lleva la cuenta de la que lo tendría.
 */

// Sin esto, Chromium frena y deja de pintar las ventanas que nadie ve.
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");

// El selector de carpetas del sistema saldría en la pantalla: se da por cancelado. El test que lo
// necesite pone el suyo.
dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });

// Las notificaciones también saldrían. El test que las necesite pone el suyo.
Notification.prototype.show = () => {};

/** La que tendría el foco. */
let focused = null;
BrowserWindow.getFocusedWindow = () => focused;

function focus(window) {
  if (window.isDestroyed() || focused === window) return;
  focused = window;
  app.emit("browser-window-focus", {}, window);
}

function blur(window) {
  if (focused === window) focused = null;
}

const { restore } = BrowserWindow.prototype;
Object.assign(BrowserWindow.prototype, {
  show() {
    this.showInactive();
    focus(this);
  },
  focus() {
    if (this.isVisible()) focus(this);
  },
  moveTop() {},
  restore() {
    // Restaurar una ventana normal en Windows le da el foco; una que no lo admite, no.
    restore.call(this);
    focus(this);
  },
});

function moveOffscreen(window) {
  const displays = screen.getAllDisplays();
  const right = Math.max(...displays.map(({ bounds }) => bounds.x + bounds.width));
  const { width, height } = window.getBounds();
  const bounds = { x: right + 500, y: screen.getPrimaryDisplay().bounds.y, width, height };
  window.setBounds(bounds);
  // Al pasar a una pantalla con otra escala, Windows cambia el tamaño: ya en ella, se repite.
  window.setBounds(bounds);
}

app.on("browser-window-created", (_event, window) => {
  moveOffscreen(window);
  window.setSkipTaskbar(true);
  window.on("minimize", () => blur(window));
  window.on("hide", () => blur(window));
  window.on("closed", () => blur(window));
});

/**
 * El constructor muestra la ventana y le da el foco, salvo que se le diga que no. A la app se le
 * entrega este, que siempre la crea oculta y después la muestra con el `show` de arriba.
 */
const OffscreenWindow = new Proxy(BrowserWindow, {
  construct(Window, [options = {}]) {
    const window = new Window({ ...options, show: false });
    process.nextTick(() => {
      if (options.show !== false && !window.isDestroyed()) window.show();
    });
    return window;
  },
});

// `electron` no deja cambiar lo que exporta: a la app compilada se le da otro módulo en su lugar.
const appUrl = pathToFileURL(resolve(__dirname, "../out/main/")).href;
const offscreenUrl = "offscreen:electron";
const exported = Symbol.for(offscreenUrl);
globalThis[exported] = { electron, OffscreenWindow };
const names = Object.keys(electron).filter((name) => name !== "BrowserWindow");

registerHooks({
  resolve(specifier, context, nextResolve) {
    const isApp = specifier === "electron" && context.parentURL?.startsWith(appUrl);
    return isApp
      ? { url: offscreenUrl, format: "module", shortCircuit: true }
      : nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url !== offscreenUrl) return nextLoad(url, context);
    const source = `const { electron, OffscreenWindow } = globalThis[Symbol.for("${offscreenUrl}")];
      export const { ${names.join(", ")} } = electron;
      export { OffscreenWindow as BrowserWindow };`;
    return { format: "module", source, shortCircuit: true };
  },
});
