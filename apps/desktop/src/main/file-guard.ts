import { constants } from "node:fs";
import { access, open, realpath, stat, statfs } from "node:fs/promises";
import { posix, win32 } from "node:path";
import type { CarpetaProblem } from "../shared/ajustes.ts";

export interface FileGuardOptions {
  platform: NodeJS.Platform;
  /** La carpeta personal de quien usa la computadora. */
  home: string;
  env: Readonly<Record<string, string | undefined>>;
}

export type RootCheck =
  /** `path` es la ruta real. `freeBytes`, el espacio libre, o `null` si el sistema no lo dice. */
  { ok: true; path: string; freeBytes: number | null } | { ok: false; problem: CarpetaProblem };

export type FileGuard = ReturnType<typeof createFileGuard>;

/**
 * El único módulo que toca el disco del Usuario: todo lo que las Descargas leen o escriben pasa por
 * aquí. No tiene, ni debe tener, ninguna operación de borrar.
 */
export function createFileGuard({ platform, home, env }: FileGuardOptions) {
  const paths = platform === "win32" ? win32 : posix;
  const systemFolders = findSystemFolders({ platform, home, env });

  const isInside = (folder: string, path: string) => {
    // Windows ya ignora las mayúsculas en `relative`; macOS también las ignora en sus discos.
    const [from, to] =
      platform === "darwin" ? [folder.toLowerCase(), path.toLowerCase()] : [folder, path];
    const relative = paths.relative(from, to);
    return relative.split(paths.sep)[0] !== ".." && !paths.isAbsolute(relative);
  };

  /** Por qué no se escribe nunca en esa ruta, que ya no tiene `..`. */
  const forbiddenProblem = (path: string, folders: string[]): CarpetaProblem | null => {
    if (paths.parse(path).root === path) return "drive-root";
    return folders.some((folder) => isInside(folder, path)) ? "system" : null;
  };

  return {
    /** Comprueba si una carpeta sirve de Carpeta raíz. No escribe nada en ella. */
    async checkRoot(folder: string): Promise<RootCheck> {
      const reject = (problem: CarpetaProblem): RootCheck => ({ ok: false, problem });
      if (!paths.isAbsolute(folder)) return reject("missing");
      const asked = paths.resolve(folder);
      const forbidden = forbiddenProblem(asked, systemFolders);
      if (forbidden) return reject(forbidden);

      try {
        // Un enlace puede llevar a una carpeta del sistema, o ser una de ellas.
        const path = paths.resolve(await realpath(asked));
        const realFolders = await Promise.all(
          systemFolders.map((one) => realpath(one).catch(() => one)),
        );
        const realForbidden = forbiddenProblem(path, [...systemFolders, ...realFolders]);
        if (realForbidden) return reject(realForbidden);
        if (!(await stat(path)).isDirectory()) return reject("missing");
        await assertWritable(path, platform);
        return { ok: true, path, freeBytes: await readFreeBytes(path) };
      } catch (error) {
        return reject(isDenied(error) ? "not-writable" : "missing");
      }
    },
  };
}

/** Las carpetas en las que la app no escribe nunca, ni en lo que tienen dentro. */
function findSystemFolders({ platform, home, env }: FileGuardOptions) {
  if (platform === "darwin") {
    return ["/System", "/Library", "/Applications", posix.join(home, "Library")];
  }
  if (platform !== "win32") {
    return ["/etc", "/usr", "/bin", "/sbin", "/var", "/boot", "/proc"];
  }
  const drive = `${env.SystemDrive ?? "C:"}\\`;
  const usual = ["Windows", "Program Files", "Program Files (x86)", "ProgramData"];
  // Pueden estar en otro sitio, y entonces lo dicen estas variables.
  const moved = [
    env.SystemRoot,
    env.ProgramFiles,
    env["ProgramFiles(x86)"],
    env.ProgramW6432,
    env.ProgramData,
    env.APPDATA,
    env.LOCALAPPDATA,
  ].filter((folder) => folder !== undefined && win32.isAbsolute(folder)) as string[];
  return [...usual.map((name) => drive + name), win32.join(home, "AppData"), ...moved];
}

/** Rechaza si no se pueden crear archivos en esa carpeta. No crea ninguno. */
async function assertWritable(folder: string, platform: NodeJS.Platform) {
  if (platform !== "win32") return access(folder, constants.W_OK | constants.X_OK);
  // En Windows `access` no mira los permisos. Abrir la carpeta para escribir pide justo los de
  // crear en ella archivos y carpetas.
  await (await open(folder, "r+")).close();
}

async function readFreeBytes(folder: string) {
  try {
    const { bavail, bsize } = await statfs(folder);
    return bavail * bsize;
  } catch {
    return null;
  }
}

const isDenied = (error: unknown) =>
  ["EACCES", "EPERM", "EROFS"].includes((error as NodeJS.ErrnoException).code ?? "");
