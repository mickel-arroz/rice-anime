// Lo usan los que Electron carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { registerHooks } = require("node:module");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const electron = require("electron");

/** Lo que la app recibe en lugar de lo que exporta `electron`, por su nombre. */
const replaced = {};
exports.replaceElectron = (doubles) => Object.assign(replaced, doubles);

// `electron` no deja cambiar lo que exporta: a la app compilada se le da otro módulo en su lugar.
const appUrl = pathToFileURL(resolve(__dirname, "../out/main/")).href;
const doubleUrl = "double:electron";
globalThis[Symbol.for(doubleUrl)] = { electron, replaced };

registerHooks({
  resolve(specifier, context, nextResolve) {
    const isApp = specifier === "electron" && context.parentURL?.startsWith(appUrl);
    return isApp
      ? { url: doubleUrl, format: "module", shortCircuit: true }
      : nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url !== doubleUrl) return nextLoad(url, context);
    const names = Object.keys(electron).filter((name) => !(name in replaced));
    const source = `const { electron, replaced } = globalThis[Symbol.for("${doubleUrl}")];
      export const { ${names.join(", ")} } = electron;
      export const { ${Object.keys(replaced).join(", ")} } = replaced;`;
    return { format: "module", source, shortCircuit: true };
  },
});
