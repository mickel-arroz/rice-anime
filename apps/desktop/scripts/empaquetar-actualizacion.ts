import { execFileSync } from "node:child_process";
import { build } from "electron-builder";
import { testFeedUrl, testVersionDir, testVersions } from "./actualizacion-de-prueba.ts";

// Empaqueta lo que ya compiló `pnpm package` con las versiones de la prueba, sin publicar nada.
const isLinux = process.platform === "linux";
const [version] = process.argv.slice(2);

if (version) {
  await build({
    publish: "never",
    // Aquí, y no en `config`, que se añadiría a los formatos de `electron-builder.ts`.
    ...(isLinux ? { linux: ["AppImage"] } : { win: ["nsis"] }),
    x64: true,
    // Se añade a `electron-builder.ts`.
    config: {
      extraMetadata: { version },
      directories: { output: testVersionDir(version) },
      // En una lista reemplaza a la de GitHub; suelta, se mezclaría con ella.
      publish: [{ provider: "generic", url: testFeedUrl }],
      compression: "store",
    },
  });
} else {
  // Un proceso para cada una: electron-builder modifica la configuración que carga, y la segunda no
  // sería válida.
  for (const one of isLinux ? testVersions : testVersions.slice(0, 1)) {
    execFileSync(process.execPath, [import.meta.filename, one], { stdio: "inherit" });
  }
}
