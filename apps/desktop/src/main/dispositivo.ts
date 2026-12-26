import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dispositivoId } from "@rice-anime/shared";
import { z } from "zod";
import { replaceFile } from "./replace-file.ts";

const idsSchema = z.object({
  /** El de cualquier Usuario que entre aquí, mientras no lo desvinculen. */
  id: dispositivoId,
  /** El de quien ya lo desvinculó, por el id del Usuario. */
  usuarios: z.record(z.string(), dispositivoId).catch({}),
});
type Ids = z.infer<typeof idsSchema>;

/**
 * El id del Dispositivo de cada Usuario en esta instalación. Todos empiezan con el mismo, que se genera
 * la primera vez y se conserva en `file`: la API los distingue por su Usuario. Cerrar la sesión no lo
 * cambia; desvincularlo sí, y solo a ese Usuario.
 */
export function createDispositivoId(file: string) {
  let loading: Promise<Ids> | undefined;
  let ids: Ids | undefined;
  const idOf = ({ id, usuarios }: Ids, usuarioId: string) => usuarios[usuarioId] ?? id;

  return {
    async id(usuarioId: string) {
      if (ids) return idOf(ids, usuarioId);
      loading ??= loadOrCreate(file).finally(() => {
        loading = undefined;
      });
      const loaded = await loading;
      // Mientras tanto lo pudieron desvincular.
      ids ??= loaded;
      return idOf(ids, usuarioId);
    },

    /** Le cambia a ese Usuario ese id por uno nuevo, si sigue siendo el suyo. */
    discard(usuarioId: string, id: string) {
      if (!ids || id !== idOf(ids, usuarioId)) return;
      ids = { ...ids, usuarios: { ...ids.usuarios, [usuarioId]: randomUUID() } };
      try {
        save(file, ids);
      } catch (error) {
        // Al reabrir la app volvería el anterior: la API lo rechaza, y se descarta otra vez.
        console.error("No se pudo guardar el id nuevo del Dispositivo:", error);
      }
    },
  };
}

const save = (file: string, ids: Ids) => replaceFile(file, JSON.stringify(ids));

async function loadOrCreate(file: string): Promise<Ids> {
  const known = await load(file);
  if (known) return known;

  const ids = { id: randomUUID(), usuarios: {} };
  save(file, ids);
  return ids;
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
    return idsSchema.parse(JSON.parse(content));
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
