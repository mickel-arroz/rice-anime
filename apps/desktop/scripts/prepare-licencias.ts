import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import versions from "./herramientas.json" with { type: "json" };

/** Lo que se necesita de `herramientas.json` para saber de dónde sale cada programa. */
interface Sources {
  ffmpeg: { url: string }[];
  "yt-dlp": { url: string };
}

/** Una biblioteca de las que Vite mete en la app, como la anota en `licencias.json`. */
interface Library {
  name: string;
  version: string;
  identifier?: string;
  text?: string;
}

/** Con qué licencia se compiló ffmpeg y dónde está su código, según de dónde se baja. */
function ffmpegNotice(url: string) {
  const btbn = /BtbN\/FFmpeg-Builds\/releases\/download\/([^/]+)\/ffmpeg-(n[^/]+?-g(\w+))-.*lgpl/;
  const [, build, version, commit] = btbn.exec(url) ?? [];
  if (build) {
    return `ffmpeg y ffprobe ${version}
Licencia: GNU LGPL, versión 3 o posterior (LGPL-3.0.txt, que se apoya en GPL-3.0.txt).
Compilación de BtbN: ${url}
Código fuente: https://github.com/FFmpeg/FFmpeg/tree/${commit}
Cómo se compiló: https://github.com/BtbN/FFmpeg-Builds/tree/${build}`;
  }
  const [, release] =
    /ffmpeg\.martin-riedl\.de\/download\/macos\/\w+\/\d+_([\d.]+)\//.exec(url) ?? [];
  if (release) {
    return `ffmpeg y ffprobe ${release}
Licencia: GNU GPL, versión 3 o posterior (GPL-3.0.txt), porque incluye x264 y x265.
Compilación de Martin Riedl: ${url}
Código fuente: https://ffmpeg.org/releases/ffmpeg-${release}.tar.xz
Cómo se compiló: https://git.martin-riedl.de/ffmpeg/build-script`;
  }
  throw new Error(`No se sabe con qué licencia se distribuye ${url}`);
}

function ytDlpNotice(url: string) {
  const [, version] = /yt-dlp\/yt-dlp\/releases\/download\/([^/]+)\//.exec(url) ?? [];
  if (!version) throw new Error(`No se sabe con qué licencia se distribuye ${url}`);
  return `yt-dlp ${version}
Licencia: el ejecutable, GNU GPL, versión 3 o posterior (GPL-3.0.txt). El código propio de yt-dlp es
de dominio público (yt-dlp-Unlicense.txt). Las licencias de lo demás que trae están en
THIRD_PARTY_LICENSES.txt, en la carpeta _internal que acompaña al programa.
Descarga: ${url}
Código fuente: https://github.com/yt-dlp/yt-dlp/tree/${version}`;
}

/** De dónde sale cada programa externo, con qué licencia y dónde está su código. Cada aviso, una vez. */
export function programNotices(builds: Sources[]): string[] {
  return [
    ...new Set(builds.map(({ ffmpeg: [first] }) => ffmpegNotice(first?.url ?? "ffmpeg"))),
    ...new Set(builds.map((build) => ytDlpNotice(build["yt-dlp"].url))),
  ];
}

/**
 * Los avisos de los programas externos que acompañan a la app en un sistema. Son de varias
 * compilaciones si el paquete sirve para varias arquitecturas, como el de macOS.
 */
export function externalNotices(...builds: Sources[]): string {
  const notices = [
    `rice-anime incluye estos programas, sin modificar. La app los ejecuta aparte: están en la carpeta
"tools" de sus recursos y se pueden reemplazar por otra versión.`,
    ...(builds.length > 1
      ? [
          `ffmpeg y ffprobe se compilan por separado para Intel y para Apple Silicon. Aquí las dos versiones
van unidas en un solo archivo (con lipo), sin cambiar ninguna.`,
        ]
      : []),
    ...programNotices(builds),
    `La app está hecha con Electron y Chromium, cuyas licencias acompañan al programa, y con las
bibliotecas de bibliotecas.txt.`,
  ];
  return `${notices.join("\n\n")}\n`;
}

/** Las licencias de las bibliotecas de JavaScript y las fuentes que van dentro de la app. */
export function javascriptNotices(libraries: Library[]): string {
  const byName = new Map(
    libraries.map((library) => [`${library.name} ${library.version}`, library]),
  );
  return [...byName]
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([title, { identifier, text }]) => {
      if (!identifier && !text) throw new Error(`${title} no dice su licencia`);
      return `${[title, identifier && `Licencia: ${identifier}`, text].filter(Boolean).join("\n\n")}\n`;
    })
    .join(`\n${"-".repeat(80)}\n\n`);
}

if (import.meta.main) {
  const appDir = resolve(import.meta.dirname, "..");
  // El paquete de macOS es universal.
  const archs = process.platform === "darwin" ? ["x64", "arm64"] : [process.arch];
  const builds = archs.map((arch) => {
    const key = `${process.platform}-${arch}`;
    const tools = (versions as Record<string, Sources>)[key];
    if (!tools) throw new Error(`No hay ffmpeg ni yt-dlp fijados para ${key}`);
    return tools;
  });
  const libraries = await Promise.all(
    ["main", "preload", "renderer"].map(async (part): Promise<Library[]> => {
      const file = join(appDir, "out", part, "licencias.json");
      return JSON.parse(await readFile(file, "utf8"));
    }),
  );

  const target = join(appDir, "out/licencias");
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  await cp(join(appDir, "build/licencias"), target, { recursive: true });
  await writeFile(join(target, "AVISOS.txt"), externalNotices(...builds));
  await writeFile(join(target, "bibliotecas.txt"), javascriptNotices(libraries.flat()));
}
