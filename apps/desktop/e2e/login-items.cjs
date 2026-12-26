// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { app } = require("electron");

/**
 * El ajuste de inicio de Windows y macOS. El de verdad haría que la app de los tests arrancara con la
 * computadora de quien los corre: aquí queda en `loginItems`, donde el test lo ve y lo cambia. En
 * Linux es un archivo, y `XDG_CONFIG_HOME` lo lleva a la carpeta del test.
 */
const loginItems = { entries: [], isRefusing: false };
globalThis.loginItems = loginItems;

app.setLoginItemSettings = ({ name, path, args = [], openAtLogin }) => {
  if (loginItems.isRefusing) return;
  loginItems.entries = loginItems.entries.filter((entry) => entry.name !== name);
  if (openAtLogin) loginItems.entries.push({ name, path, args, scope: "user", enabled: true });
};
app.getLoginItemSettings = ({ path } = {}) => ({
  openAtLogin: loginItems.entries.length > 0,
  wasOpenedAtLogin: false,
  launchItems: loginItems.entries.filter((entry) => entry.path === path),
});
