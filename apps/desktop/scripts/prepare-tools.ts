import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { chmod, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { herramientasIn, preparedDir } from "../src/main/descargas/herramientas.ts";
import versions from "./herramientas.json" with { type: "json" };

const run = promisify(execFile);
const { platform } = process;

interface Archive {
  url: string;
  sha256: string;
}
export interface Tools {
  /** Solo se sacan esos archivos. */
  ffmpeg: (Archive & { extract: string[] })[];
  /** Se saca entero: el programa trae al lado sus bibliotecas. */
  "yt-dlp": Archive;
}

/** En Windows, el del sistema: el de Git Bash no abre un `.zip`. */
export const tarProgram = (platform: NodeJS.Platform) =>
  platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32/tar.exe") : "tar";

/** Baja un archivo y lo guarda solo si es el que se fijó en el repo. */
async function download({ url, sha256 }: Archive, file: string) {
  console.log(`Bajando ${url}`);
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url} respondió ${response.status}`);
  const hash = createHash("sha256");
  await pipeline(
    response.body,
    async function* (chunks) {
      for await (const chunk of chunks) {
        hash.update(chunk);
        yield chunk;
      }
    },
    createWriteStream(file),
  );
  const actual = hash.digest("hex");
  if (actual === sha256) return;
  await rm(file);
  throw new Error(`El SHA-256 de ${url} no coincide: se esperaba ${sha256} y llegó ${actual}`);
}

async function extract(archive: string, to: string, files: string[] = []) {
  await mkdir(to, { recursive: true });
  // El `tar` de Linux no abre un `.zip`.
  if (platform === "linux" && archive.endsWith(".zip")) {
    await run("unzip", ["-q", archive, ...files, "-d", to]);
  } else {
    await run(tarProgram(platform), ["-xf", archive, "-C", to, ...files]);
  }
}

/**
 * Deja ffmpeg, ffprobe y yt-dlp en esa carpeta, que es solo suya. No hace nada si ya tiene esas
 * versiones.
 */
export async function prepareTools(tools: Tools, target: string) {
  const versionFile = join(target, "version.json");
  const version = JSON.stringify(tools);
  if ((await readFile(versionFile, "utf8").catch(() => null)) === version) return;
  await rm(target, { recursive: true, force: true });
  const temporary = join(target, "temporal");
  await mkdir(temporary, { recursive: true });

  const paths = herramientasIn(target, platform);
  for (const { extract: files, ...archive } of tools.ffmpeg) {
    const file = join(temporary, basename(archive.url));
    await download(archive, file);
    await extract(file, temporary, files);
    for (const name of files) await rename(join(temporary, name), join(target, basename(name)));
  }

  const file = join(temporary, basename(tools["yt-dlp"].url));
  await download(tools["yt-dlp"], file);
  const folder = join(paths.ytDlp, "..");
  await extract(file, folder);
  // Su nombre cambia con el sistema: `yt-dlp_linux`, `yt-dlp_macos`…
  const program = (await readdir(folder)).find((name) => name.startsWith("yt-dlp"));
  if (!program) throw new Error(`${tools["yt-dlp"].url} no trae yt-dlp`);
  await rename(join(folder, program), paths.ytDlp);

  for (const path of Object.values(paths)) await chmod(path, 0o755);
  await rm(temporary, { recursive: true });
  // Al final: si algo falla antes, la próxima vez se empieza de nuevo.
  await writeFile(versionFile, version);
}

/** Los que se fijaron en el repo para una arquitectura de este sistema. */
export function pinnedTools(arch: string) {
  const key = `${platform}-${arch}`;
  const tools = (versions as Record<string, Tools>)[key];
  if (!tools) throw new Error(`No hay ffmpeg ni yt-dlp fijados para ${key}`);
  return tools;
}

/** Deja listos los de una arquitectura de este sistema, y devuelve su carpeta. */
export async function prepareArch(arch: string) {
  const target = preparedDir(join(import.meta.dirname, "../tools"), arch);
  await prepareTools(pinnedTools(arch), target);
  return target;
}

/** Las de esta computadora, o las de las arquitecturas que se pidan: `prepare-tools.ts x64 arm64`. */
if (import.meta.main) {
  const requested = process.argv.slice(2);
  for (const arch of requested.length > 0 ? requested : [process.arch]) {
    const target = await prepareArch(arch);
    if (arch !== process.arch) {
      console.log(`${platform}-${arch}: preparado. No se ejecuta, porque es de otra arquitectura`);
      continue;
    }
    const { ffmpeg, ytDlp } = herramientasIn(target, platform);
    for (const [path, flag] of [
      [ffmpeg, "-version"],
      [ytDlp, "--version"],
    ] as const) {
      const { stdout } = await run(path, [flag], { windowsHide: true });
      console.log(`${basename(path)}: ${stdout.split("\n")[0]?.trim()}`);
    }
  }
}
