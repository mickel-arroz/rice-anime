// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { app } = require("electron");

/**
 * Playwright le habla a la app por el inspector de Node, que se cuela en mitad de lo que esté haciendo. Al
 * cerrarla así dentro de un `fetch`, este se cancela cuando aún no terminó de empezar, y undici lanza una excepción
 * que nadie captura: `assert(controller != null)`. Sin inspector, lo que pide el sistema o el Usuario espera su
 * turno: aquí también.
 */
const { quit } = app;
app.quit = () => void setImmediate(() => quit.call(app));
