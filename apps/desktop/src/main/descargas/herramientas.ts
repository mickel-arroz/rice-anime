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

/** Los programas de esta computadora, o `null` si falta preparar alguno. */
export function findHerramientas(toolsDir: string): Herramientas | null {
  const { platform, arch } = process;
  const found = herramientasIn(join(toolsDir, `${platform}-${arch}`), platform);
  return Object.values(found).every((path) => existsSync(path)) ? found : null;
}
