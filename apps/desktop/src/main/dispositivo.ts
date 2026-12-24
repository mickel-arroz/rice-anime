import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dispositivoId } from "@rice-anime/shared";
import { replaceFile } from "./replace-file.ts";

/**
 * Id de esta instalación: se genera la primera vez y se conserva en `file`. No depende de la
 * sesión, así que cerrarla no lo cambia. Solo cambia si el Dispositivo se desvinculó.
 */
export function createDispositivoId(file: string) {
  let loaded: Promise<string> | undefined;
  let current: string | undefined;

  return {
    id() {
      loaded ??= loadOrCreate(file).then(
        (id) => {
          current = id;
          return id;
        },
        (error) => {
          loaded = undefined;
          throw error;
        },
      );
      return loaded;
    },

    /** Cambia ese id por uno nuevo, si sigue siendo el de esta instalación. */
    discard(id: string) {
      if (id !== current) return;
      current = randomUUID();
      loaded = Promise.resolve(current);
      try {
        save(file, current);
      } catch (error) {
        // Al reabrir la app volvería el anterior: la API lo rechaza, y se descarta otra vez.
        console.error("No se pudo guardar el id nuevo del Dispositivo:", error);
      }
    },
  };
}

const save = (file: string, id: string) => replaceFile(file, JSON.stringify({ id }));

async function loadOrCreate(file: string) {
  const known = await load(file);
  if (known) return known;

  const id = randomUUID();
  save(file, id);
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
