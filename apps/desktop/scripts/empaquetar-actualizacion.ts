import { build } from "electron-builder";
import { testFeedUrl, testVersionDir, testVersions } from "./actualizacion-de-prueba.ts";

// Empaqueta lo que ya compiló `pnpm package` con las versiones de la prueba, sin publicar nada.
const isLinux = process.platform === "linux";
for (const version of isLinux ? testVersions : testVersions.slice(0, 1)) {
  await build({
    publish: "never",
    // Se añade a `electron-builder.ts`.
    config: {
      extraMetadata: { version },
      directories: { output: testVersionDir(version) },
      // En una lista reemplaza a la de GitHub; suelta, se mezclaría con ella.
      publish: [{ provider: "generic", url: testFeedUrl }],
      compression: "store",
      linux: { target: [{ target: "AppImage", arch: ["x64"] }] },
    },
  });
}
