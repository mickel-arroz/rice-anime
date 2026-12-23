import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { dispositivoId } from "@rice-anime/shared";

/**
 * Id de esta instalación: se genera la primera vez y se conserva en `file`. No depende de la
 * sesión, así que cerrarla no lo cambia.
 */
export function createDispositivoId(file: string) {
  let loaded: Promise<string> | undefined;

  return () => {
    loaded ??= loadOrCreate(file).catch((error) => {
      loaded = undefined;
      throw error;
    });
    return loaded;
  };
}

async function loadOrCreate(file: string) {
  const saved = await load(file);
  if (saved) return saved;

  const id = randomUUID();
  // Se reemplaza de una vez, para no dejar un archivo a medias si la app se cierra.
  const partial = `${file}.tmp`;
  await writeFile(partial, JSON.stringify({ id }));
  await rename(partial, file);
  return id;
}

/**
 * `undefined` si no hay un id guardado o el archivo está dañado. Cualquier otro fallo se propaga:
 * generar un id nuevo duplicaría el Dispositivo.
 */
async function load(file: string) {
  let content: string;
  try {
    content = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    return dispositivoId.parse(JSON.parse(content).id);
  } catch {
    return undefined;
  }
}

/** Nombre del sistema como lo conoce el Usuario. Windows 11 sigue diciendo que es el 10.0. */
export function osName(platform: NodeJS.Platform, version: string) {
  if (platform === "win32") {
    return Number(version.split(".")[2]) >= 22000 ? "Windows 11" : "Windows 10";
  }
  return platform === "darwin" ? `macOS ${version}` : "Linux";
}

/** Nombre por defecto del Dispositivo, a partir del nombre de red de la computadora. */
export function computerName(hostname: string) {
  return hostname.trim().replace(/\.local$/, "") || "Computadora sin nombre";
}
