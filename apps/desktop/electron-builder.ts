import { appProtocol } from "@rice-anime/shared";
import { Arch, type Configuration } from "electron-builder";
import { firmar } from "./scripts/firma/firmar.ts";
import { prepareArch } from "./scripts/prepare-tools.ts";
import { packageVersion } from "./scripts/version.ts";
import { appId } from "./src/main/app-id.ts";

const name = "rice-anime";
const owner = "mickel-arroz";

/** Un nombre con espacios cambiaría al subirlo a GitHub, y la actualización no lo encontraría. */
const artifactName = (system: string) => `${name}-\${version}-${system}-\${arch}.\${ext}`;

/** Con cualquier otro, Chromium usa el inglés. Los nombres valen en los tres sistemas. */
const electronLanguages = ["es", "es-419", "en-US"];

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
    // Con ese nombre lo instala el `.deb`, y así reconoce el escritorio la ventana.
    desktopName: `${name}.desktop`,
  },
  directories: { output: "dist", buildResources: "build" },
  // Todo va dentro del bundle: no hay `node_modules` que copiar.
  files: ["out/{main,preload,renderer}/**", "!out/*/licencias.json", "package.json"],
  npmRebuild: false,
  // Una vez por arquitectura: el paquete universal de macOS lleva las dos.
  beforePack: async ({ arch }) => {
    await prepareArch(Arch[arch]);
  },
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
  mac: {
    target: [{ target: "dmg", arch: ["universal"] }],
    category: "public.app-category.video",
    electronLanguages,
    // Firma ad-hoc, sin certificado (ADR 0006): Apple Silicon no ejecuta nada sin firmar. El runtime
    // reforzado solo sirve para notarizar, y con esta firma impediría cargar las bibliotecas.
    identity: "-",
    hardenedRuntime: false,
    notarize: false,
    // ffmpeg y yt-dlp ya vienen firmados. Volver a hacerlo no aporta nada, y el `Python.framework` de
    // yt-dlp no tiene la forma que espera `codesign`.
    signIgnore: "/Contents/Resources/tools/",
    artifactName: artifactName("mac"),
  },
  // En macOS la app no se actualiza sola.
  dmg: { writeUpdateInfo: false },
  linux: {
    target: [
      { target: "AppImage", arch: ["x64"] },
      { target: "deb", arch: ["x64"] },
    ],
    category: "AudioVideo;Video",
    electronLanguages,
    maintainer: `${owner} <111148461+${owner}@users.noreply.github.com>`,
    artifactName: artifactName("linux"),
  },
  deb: {
    // Las de electron-builder y dos que olvida, sin las que Electron no arranca: `libgbm1` y la de
    // sonido, que cambió de nombre en Ubuntu 24.04 y Debian 13.
    depends: [
      "libgtk-3-0",
      "libnotify4",
      "libnss3",
      "libxss1",
      "libxtst6",
      "xdg-utils",
      "libatspi2.0-0",
      "libuuid1",
      "libsecret-1-0",
      "libgbm1",
      "libasound2t64 | libasound2",
    ],
  },
  // La que trae por defecto necesita libfuse2, que Ubuntu ya no instala.
  toolsets: { appimage: "1.0.3" },
} satisfies Configuration;
