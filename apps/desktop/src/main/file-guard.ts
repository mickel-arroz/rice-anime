import { type BigIntStats, constants } from "node:fs";
import { posix, win32 } from "node:path";
import { maxFileCreationMs, maxWindowsPath } from "@rice-anime/shared";
import { z } from "zod";
import type { CarpetaProblem } from "../shared/ajustes.ts";
import { createArchivos, type OpenFile } from "./archivos.ts";
import { createJsonFile } from "./json-file.ts";

export interface FileGuardOptions {
  platform: NodeJS.Platform;
  /** La carpeta personal de quien usa la computadora. */
  home: string;
  env: Readonly<Record<string, string | undefined>>;
  /** Donde se recuerda qué archivos creó la app: solo esos se pueden volver a escribir. */
  createdFile: string;
  /**
   * La de los datos de la app y la del programa. Desinstalar o actualizar la app las borra enteras: la
   * Carpeta raíz no puede estar dentro.
   */
  appFolders: string[];
}

export type RootCheck =
  /** `path` es la ruta real. `freeBytes`, el espacio libre, o `null` si el sistema no lo dice. */
  { ok: true; path: string; freeBytes: number | null } | { ok: false; problem: CarpetaProblem };

/** Por qué no se pudo leer o escribir en la Carpeta raíz. */
export type DiskProblem =
  /** En su lugar hay algo que la app no creó. */
  "foreign-file" | "path-too-long" | "not-writable" | "no-space" | "missing";

export class DiskError extends Error {
  override name = "DiskError";
  readonly problem: DiskProblem;
  /** El archivo o la carpeta donde pasó. */
  readonly path: string;

  constructor(problem: DiskProblem, path: string, cause?: unknown) {
    super(`${problem}: ${path}`, { cause });
    this.problem = problem;
    this.path = path;
  }
}

export interface DiskFile {
  name: string;
  path: string;
  sizeBytes: number;
}

/** Un archivo a medias, que solo escribe la app. */
export interface PartialFile {
  /**
   * Para que un programa externo escriba en él, sin decirle su ruta: así no puede tocar otra cosa. Está
   * vacío y al principio, y el programa puede saltar dentro de él.
   */
  fd: number;
  /** Lo escribe entero desde ese byte. Se pueden escribir varios trozos a la vez. */
  write(data: Uint8Array, position: number): Promise<void>;
  /** Le da ese tamaño: lo que falte por escribir son ceros, y si no cabe falla antes de bajar nada. */
  reserve(sizeBytes: number): Promise<void>;
  /** Termina cuando lo escrito ya no se pierde aunque se apague la computadora. */
  sync(): Promise<void>;
  /** Lo que hay escrito desde ahí: esos bytes, o menos si se acaba. */
  read(position: number, length: number): Promise<Uint8Array>;
  /** Lo deja a medias. */
  close(): Promise<void>;
  /**
   * Le da su nombre definitivo y devuelve lo que hay de verdad en el disco. Si no pesa eso, lo deja a
   * medias y devuelve `null`.
   */
  finish(name: string, sizeBytes: number): Promise<Pick<DiskFile, "path" | "sizeBytes"> | null>;
}

/** Un archivo parcial que la app dejó a medias. */
export interface LeftPartial {
  sizeBytes: number;
  /** Lo que hay desde ese byte: esos, o menos si se acaba. */
  read(position: number, length: number): Promise<Uint8Array>;
  /** Lo abre como está, para seguir escribiendo en él. */
  open(): Promise<PartialFile>;
}

/**
 * La Carpeta raíz, ya comprobada. Todo se pide por el nombre de una carpeta y de un archivo suyo:
 * no hay forma de nombrar algo de fuera. Lo que falla en el disco es un `DiskError`.
 */
export interface Root {
  path: string;
  /** Al abrirla, o `null` si el sistema no lo dice. */
  freeBytes: number | null;
  /** La ruta completa de una carpeta suya, para decírsela al Usuario. */
  pathOf(folder: string): string;
  listFolders(): Promise<string[]>;
  listFiles(folder: string): Promise<DiskFile[]>;
  /** Lo que hay en un archivo, sea de quien sea, desde ese byte: esos, o menos si se acaba. */
  readFile(folder: string, name: string, position: number, length: number): Promise<Uint8Array>;
  /** Si ese archivo lo creó la app, y por eso lo puede reemplazar. */
  isOwn(folder: string, name: string): Promise<boolean>;
  /** Crea la carpeta si no está. `false` si ese nombre lo ocupa algo que no se puede usar. */
  createFolder(name: string): Promise<boolean>;
  /** Abre un archivo parcial vacío: uno nuevo, o el que dejó a medias la app. */
  openPartial(folder: string, name: string): Promise<PartialFile>;
  /** El archivo parcial que dejó a medias la app, o `null` si no hay. */
  findPartial(folder: string, name: string): Promise<LeftPartial | null>;
}

/** Una carpeta en la que no puede estar la Carpeta raíz, y por qué. */
interface ForbiddenFolder {
  path: string;
  problem: Extract<CarpetaProblem, "app" | "system">;
}

export type FileGuard = ReturnType<typeof createFileGuard>;

const fingerprint = z.object({ ino: z.string(), born: z.string() });
/**
 * Lo que se sabe de cada archivo que creó la app, por su ruta. Se anota antes de tocar el disco: si la app
 * muere a la mitad, al volver reconoce lo que dejó.
 */
const createdSchema = z.record(
  z.string(),
  z.union([
    /** `next` es la del que se le iba a poner encima: puede ser ya ese. */
    fingerprint.extend({ next: fingerprint.optional() }),
    /** Iba a crearlo, vacío, en ese momento. */
    z.object({ creatingAt: z.number() }),
  ]),
);

/**
 * El único módulo que toca el disco del Usuario: todo lo que las Descargas leen o escriben pasa por
 * aquí. No tiene, ni debe tener, ninguna operación de borrar.
 */
export function createFileGuard({
  platform,
  home,
  env,
  createdFile,
  appFolders,
}: FileGuardOptions) {
  const { access, lstat, mkdir, open, readdir, realpath, rename, stat, statfs } = createArchivos();
  const paths = platform === "win32" ? win32 : posix;
  /**
   * Donde no se escribe nunca, y qué se responde. Antes las de la app: en Windows y macOS, la de los datos
   * está dentro de una del sistema.
   */
  const forbiddenFolders = [
    ...appFolders.map((path): ForbiddenFolder => ({ path, problem: "app" })),
    // Casi todas las variables dicen el sitio de siempre: la misma se mira una vez.
    ...[...new Set(findSystemFolders({ platform, home, env }))].map(
      (path): ForbiddenFolder => ({ path, problem: "system" }),
    ),
  ];
  const created = createJsonFile(createdFile, createdSchema, {});

  const isInside = (folder: string, path: string) => {
    // Windows ya ignora las mayúsculas en `relative`; macOS también las ignora en sus discos.
    const [from, to] =
      platform === "darwin" ? [folder.toLowerCase(), path.toLowerCase()] : [folder, path];
    const relative = paths.relative(from, to);
    return relative.split(paths.sep)[0] !== ".." && !paths.isAbsolute(relative);
  };

  /** Por qué no se escribe nunca en esa ruta, que ya no tiene `..`. */
  const forbiddenProblem = (path: string, folders: ForbiddenFolder[]): CarpetaProblem | null => {
    if (paths.parse(path).root === path) return "drive-root";
    return folders.find((folder) => isInside(folder.path, path))?.problem ?? null;
  };

  const childOf = (parent: string, name: string, max: number) => {
    // Los dos puntos, en Windows, abren otro flujo de datos o cambian de disco.
    if (name === "" || name === "." || name === ".." || /[\\/:]/.test(name)) {
      throw new Error(`Nombre no permitido: ${name}`);
    }
    const path = paths.join(parent, name);
    if (platform === "win32" && path.length > max) throw new DiskError("path-too-long", path);
    return path;
  };

  /** Lo que distingue a un archivo de otro que ocupe después su misma ruta. */
  const fingerprintOf = ({ ino, birthtimeNs }: BigIntStats) => ({
    ino: String(ino),
    born: String(birthtimeNs),
  });
  const note = (path: string, known: z.infer<typeof createdSchema>[string]) =>
    created.set({ ...created.get(), [path]: known });
  const readFingerprint = async (path: string) =>
    fingerprintOf(await lstat(path, { bigint: true }));
  const remember = async (path: string) => note(path, await readFingerprint(path));
  const forget = (path: string) => {
    const { [path]: _, ...rest } = created.get();
    created.set(rest);
  };
  /** Si lo que hay en esa ruta, o lo que se abrió en ella, es el archivo que creó la app. */
  const isOurs = async (path: string, handle?: OpenFile) => {
    const known = created.get()[path];
    if (!known) return false;
    const stats = await (handle ? handle.stat({ bigint: true }) : lstat(path, { bigint: true }));
    const found = fingerprintOf(stats);
    if ("creatingAt" in known) {
      const isIt =
        stats.size === 0n &&
        Math.abs(Number(stats.mtimeMs) - known.creatingAt) <= maxFileCreationMs;
      // Desde aquí es ese, aunque deje de estar vacío.
      if (isIt) note(path, found);
      return isIt;
    }
    const isSame = ({ ino, born }: typeof found) => {
      // Linux no conserva el número de un archivo en un disco FAT o exFAT al volver a conectarlo.
      const isStable = platform === "win32" || born === "0";
      return found.born === born && (!isStable || found.ino === ino);
    };
    return isSame(known) || (known.next !== undefined && isSame(known.next));
  };
  const assertOurs = async (path: string, handle?: OpenFile) => {
    if (!(await isOurs(path, handle))) throw new DiskError("foreign-file", path);
  };

  /** Si hay algo en esa ruta, aunque sea un enlace roto. */
  const exists = (path: string) =>
    lstat(path).then(
      () => true,
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return false;
        throw error;
      },
    );

  /** Rechaza si no se pueden crear archivos en esa carpeta. No crea ninguno. */
  async function assertWritable(folder: string) {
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

  /** Si ahí no hay nada, crea un archivo vacío. Falla si lo que hay no es de la app. */
  async function ensureOwn(path: string) {
    if (await exists(path)) return assertOurs(path);
    note(path, { creatingAt: Date.now() });
    const handle = await open(path, "wx").catch((error: NodeJS.ErrnoException) => {
      forget(path);
      // Alguien lo creó mientras tanto.
      throw error.code === "EEXIST" ? new DiskError("foreign-file", path, error) : error;
    });
    await handle.close();
    await remember(path);
  }

  function openRootAt(root: string, freeBytes: number | null): Root {
    /** La ruta de una carpeta suya que existe, sin que un enlace la saque de la Carpeta raíz. */
    const findFolder = async (name: string) => {
      const path = childOf(root, name, maxWindowsPath.folder);
      const real = await realpath(path).catch((error: NodeJS.ErrnoException) => {
        // Windows responde así si la carpeta se está borrando en ese momento.
        throw error.code === "EBADF" ? new DiskError("missing", path, error) : error;
      });
      if (real === root || !isInside(root, real)) throw new DiskError("foreign-file", path);
      return path;
    };
    /**
     * Abre un archivo de la app y comprueba lo que se abrió: su carpeta pudo cambiar desde que se
     * encontró, y Node no sabe abrir dentro de una carpeta ya abierta.
     */
    async function openChecked(folder: string, path: string, flags: string | number) {
      await findFolder(folder);
      await assertOurs(path);
      const handle = await open(path, flags);
      try {
        await assertOurs(path, handle);
        await findFolder(folder);
        return handle;
      } catch (error) {
        await handle.close();
        throw error;
      }
    }

    /** Un archivo parcial ya abierto, en esa carpeta. */
    function toPartial(folder: string, path: string, handle: OpenFile): PartialFile {
      // Cerrarlo dos veces no falla.
      const close = () => onDisk(path, () => handle.close());
      return {
        fd: handle.fd,
        write: (data, position) =>
          onDisk(path, async () => {
            // El sistema puede escribir menos de lo que se le pide.
            for (let done = 0; done < data.length; ) {
              const left = data.length - done;
              const { bytesWritten } = await handle.write(data, done, left, position + done);
              done += bytesWritten;
            }
          }),
        reserve: (sizeBytes) => onDisk(path, () => handle.truncate(sizeBytes)),
        sync: () => onDisk(path, () => handle.sync()),
        read: (position, length) =>
          onDisk(path, async () => {
            const { buffer, bytesRead } = await handle.read({
              ...{ buffer: Buffer.alloc(length), position },
            });
            return buffer.subarray(0, bytesRead);
          }),
        close,
        finish: (name, sizeBytes) =>
          onDisk(path, async () => {
            await close();
            const target = childOf(await findFolder(folder), name, maxWindowsPath.file);
            await assertOurs(path);
            if ((await stat(path)).size !== sizeBytes) return null;
            // Renombrar reemplaza sin avisar lo que haya: antes se ocupa el nombre con un archivo
            // propio, y eso sí falla si hay uno ajeno. Si ya hay uno propio, sigue entero hasta entonces.
            await ensureOwn(target);
            // Queda un instante sin cubrir: si la carpeta cambia entre esto y renombrar, no se nota.
            await findFolder(folder);
            await assertOurs(path);
            note(target, {
              ...(await readFingerprint(target)),
              next: await readFingerprint(path),
            });
            await rename(path, target);
            forget(path);
            await remember(target);
            return { path: target, sizeBytes: (await stat(target)).size };
          }),
      };
    }

    const isUsable = async (name: string) => {
      const path = await findFolder(name).catch(() => null);
      return path !== null && (await stat(path)).isDirectory();
    };

    return {
      path: root,
      freeBytes,
      pathOf: (folder) => paths.join(root, folder),

      listFolders: () =>
        onDisk(root, async () => {
          const entries = await readdir(root, { withFileTypes: true });
          const found: string[] = [];
          for (const entry of entries) {
            const isLink = entry.isSymbolicLink();
            if (entry.isDirectory() || (isLink && (await isUsable(entry.name)))) {
              found.push(entry.name);
            }
          }
          return found.sort();
        }),

      listFiles: (folder) =>
        onDisk(folder, async () => {
          const parent = await findFolder(folder);
          const found: DiskFile[] = [];
          for (const name of (await readdir(parent)).sort()) {
            const path = paths.join(parent, name);
            // Pudo desaparecer, o ser un enlace roto.
            const file = await stat(path).catch(() => null);
            if (file?.isFile()) found.push({ name, path, sizeBytes: file.size });
          }
          return found;
        }),

      readFile: (folder, name, position, length) =>
        onDisk(folder, async () => {
          const path = childOf(await findFolder(folder), name, maxWindowsPath.file);
          const handle = await open(path, "r");
          return readFrom(handle, position, length).finally(() => handle.close());
        }),

      isOwn: (folder, name) =>
        onDisk(folder, async () => {
          const path = childOf(await findFolder(folder), name, maxWindowsPath.file);
          return isOurs(path).catch((error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT") return false;
            throw error;
          });
        }),

      createFolder: (name) =>
        onDisk(name, async () => {
          const path = childOf(root, name, maxWindowsPath.folder);
          await mkdir(path).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "EEXIST") throw error;
          });
          return isUsable(name);
        }),

      openPartial: (folder, name) =>
        onDisk(folder, async () => {
          const path = childOf(await findFolder(folder), name, maxWindowsPath.file);
          await ensureOwn(path);
          const handle = await openChecked(folder, path, "r+");
          // Se vacía después de comprobar que es el de la app, y no al abrirlo.
          await handle.truncate();
          return toPartial(folder, path, handle);
        }),

      findPartial: (folder, name) =>
        onDisk(folder, async () => {
          const path = childOf(await findFolder(folder), name, maxWindowsPath.file);
          const file = await stat(path).catch(() => null);
          if (!file?.isFile() || !(await isOurs(path))) return null;
          const sizeBytes = file.size;
          return {
            sizeBytes,
            read: (position, length) =>
              onDisk(path, async () => {
                const handle = await openChecked(folder, path, "r");
                return readFrom(handle, position, length).finally(() => handle.close());
              }),
            // Así no lo crea si ya no está.
            open: () =>
              onDisk(path, async () =>
                toPartial(folder, path, await openChecked(folder, path, "r+")),
              ),
          };
        }),
    };
  }

  const guard = {
    /** Si hay algo en esa ruta. */
    isThere: (path: string) =>
      access(path).then(
        () => true,
        () => false,
      ),

    /** Comprueba si una carpeta sirve de Carpeta raíz. No escribe nada en ella. */
    async checkRoot(folder: string): Promise<RootCheck> {
      const reject = (problem: CarpetaProblem): RootCheck => ({ ok: false, problem });
      if (!paths.isAbsolute(folder)) return reject("missing");
      const asked = paths.resolve(folder);
      const forbidden = forbiddenProblem(asked, forbiddenFolders);
      if (forbidden) return reject(forbidden);

      try {
        // Un enlace puede llevar a una carpeta prohibida, o ser una de ellas.
        const path = paths.resolve(await realpath(asked));
        const withReal = await Promise.all(
          forbiddenFolders.map(async (one) => [
            one,
            { ...one, path: await realpath(one.path).catch(() => one.path) },
          ]),
        );
        // Cada una junto a la suya de verdad: las de la app siguen delante.
        const realForbidden = forbiddenProblem(path, withReal.flat());
        if (realForbidden) return reject(realForbidden);
        if (!(await stat(path)).isDirectory()) return reject("missing");
        await assertWritable(path);
        return { ok: true, path, freeBytes: await readFreeBytes(path) };
      } catch (error) {
        return reject(isDenied(error) ? "not-writable" : "missing");
      }
    },

    /** Comprueba la Carpeta raíz y la abre para leer y escribir en ella. */
    async openRoot(
      folder: string,
    ): Promise<{ ok: true; root: Root } | Extract<RootCheck, { ok: false }>> {
      const check = await guard.checkRoot(folder);
      return check.ok ? { ok: true, root: openRootAt(check.path, check.freeBytes) } : check;
    },
  };
  return guard;
}

/** Lo que se lee de un archivo de una vez. */
const readBytes = 64 * 1024;

/** Lo que hay en un archivo desde ese byte: esos, o menos si se acaba. */
async function readFrom(handle: OpenFile, start: number, length: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  for (let done = 0; done < length; ) {
    const buffer = Buffer.alloc(Math.min(length - done, readBytes));
    const { bytesRead } = await handle.read({ buffer, position: start + done });
    if (bytesRead === 0) break;
    chunks.push(buffer.subarray(0, bytesRead));
    done += bytesRead;
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/** Hace algo en el disco, y si falla dice por qué con un `DiskError`. */
async function onDisk<T>(path: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    const problem = diskProblems[(error as NodeJS.ErrnoException).code ?? ""];
    throw problem ? new DiskError(problem, path, error) : error;
  }
}

const diskProblems: Partial<Record<string, DiskProblem>> = {
  EACCES: "not-writable",
  EPERM: "not-writable",
  EROFS: "not-writable",
  EBUSY: "not-writable",
  ENOSPC: "no-space",
  EDQUOT: "no-space",
  ENOENT: "missing",
  ENODEV: "missing",
  ENXIO: "missing",
  EIO: "missing",
  ENAMETOOLONG: "path-too-long",
};

/** Las carpetas en las que la app no escribe nunca, ni en lo que tienen dentro. */
function findSystemFolders({
  platform,
  home,
  env,
}: Pick<FileGuardOptions, "platform" | "home" | "env">) {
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

const isDenied = (error: unknown) =>
  ["EACCES", "EPERM", "EROFS"].includes((error as NodeJS.ErrnoException).code ?? "");
