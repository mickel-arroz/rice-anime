import { appProtocol } from "@rice-anime/shared";
import type { Configuration } from "electron-builder";
import { firmar } from "./scripts/firma/firmar.ts";
import { packageVersion } from "./scripts/version.ts";
import { appId } from "./src/main/app-id.ts";

const name = "rice-anime";
const owner = "mickel-arroz";

/** Un nombre con espacios cambiaría al subirlo a GitHub, y la actualización no lo encontraría. */
const artifactName = (system: string) => `${name}-\${version}-${system}-\${arch}.\${ext}`;

export default {
  appId,
  productName: name,
  // El `package.json` de la app no dice nada de esto, y en desarrollo no hace falta. El nombre es
  // también el de la carpeta de datos, distinta de la de la copia sin instalar.
  extraMetadata: {
    name,
    productName: name,
    version: packageVersion(process.env),
    description: "Sigue tus Animes de jkanime y descarga sus Episodios nuevos",
    homepage: `https://github.com/${owner}/${name}`,
    author: owner,
  },
  directories: { output: "dist", buildResources: "build" },
  // Todo va dentro del bundle: no hay `node_modules` que copiar.
  files: ["out/{main,preload,renderer}/**", "!out/*/licencias.json", "package.json"],
  npmRebuild: false,
  extraResources: [
    {
      from: `tools/\${platform}-\${arch}`,
      to: "tools",
      // Cambia con la arquitectura, y el paquete universal de macOS no admite diferencias.
      filter: ["**/*", "!version.json"],
    },
    { from: "out/licencias", to: "licencias" },
  ],
  protocols: [{ name, schemes: [appProtocol] }],
  publish: { provider: "github", owner, repo: name },
  win: {
    target: [{ target: "nsis", arch: ["x64"] }],
    // Cada sistema llama a los idiomas de una forma. Con cualquier otro, Chromium usa el inglés.
    electronLanguages: ["es", "es-419", "en-US"],
    // La app instalada rechazaría toda actualización firmada con un certificado autofirmado, y una
    // versión posterior no podría arreglarlo (ADR 0006).
    verifyUpdateCodeSignature: false,
    // Sin `WIN_CSC_LINK` el paquete sale sin firmar.
    signtoolOptions: { signingHashAlgorithms: ["sha256"], sign: firmar },
    // La firma dice quién hizo un programa: los que no son nuestros van tal como se publicaron.
    signExts: ["!ffmpeg.exe", "!ffprobe.exe", "!yt-dlp.exe"],
  },
  nsis: {
    // Por usuario y sin preguntar para quién: nunca pide permisos de administrador.
    oneClick: true,
    perMachine: false,
    packElevateHelper: false,
    // `installer.nsh` pregunta si se quiere.
    createDesktopShortcut: true,
    installerLanguages: ["es_ES"],
    language: "3082",
    include: "build/installer.nsh",
    artifactName: artifactName("win"),
  },
} satisfies Configuration;
