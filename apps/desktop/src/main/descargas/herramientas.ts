import { existsSync } from "node:fs";
import { join } from "node:path";

/** Los programas externos de las Descargas. */
export interface Herramientas {
  ffmpeg: string;
  ffprobe: string;
  ytDlp: string;
}

/** Dónde deja cada programa `scripts/prepare-tools.ts`, dentro de su carpeta. */
export function herramientasIn(dir: string, platform: NodeJS.Platform): Herramientas {
  const exe = platform === "win32" ? ".exe" : "";
  return {
    ffmpeg: join(dir, `ffmpeg${exe}`),
    ffprobe: join(dir, `ffprobe${exe}`),
    // Trae al lado sus bibliotecas.
    ytDlp: join(dir, "yt-dlp", `yt-dlp${exe}`),
  };
}

/** Dónde deja `scripts/prepare-tools.ts` los de cada sistema y arquitectura. */
export const preparedDir = (toolsDir: string, arch: string = process.arch) =>
  join(toolsDir, `${process.platform}-${arch}`);

/** Los programas de esa carpeta, o `null` si falta alguno. */
export function findHerramientas(dir: string): Herramientas | null {
  const found = herramientasIn(dir, process.platform);
  return Object.values(found).every((path) => existsSync(path)) ? found : null;
}
