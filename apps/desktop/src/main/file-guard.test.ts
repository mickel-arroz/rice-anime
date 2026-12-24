import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join, sep } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createFileGuard } from "./file-guard.ts";

const windows = {
  platform: "win32",
  home: "C:\\Users\\Ana",
  env: {
    SystemDrive: "C:",
    SystemRoot: "C:\\Windows",
    ProgramFiles: "C:\\Program Files",
    "ProgramFiles(x86)": "C:\\Program Files (x86)",
    ProgramData: "C:\\ProgramData",
    APPDATA: "C:\\Users\\Ana\\AppData\\Roaming",
    LOCALAPPDATA: "E:\\Perfil\\Local",
  },
} as const;
const mac = { platform: "darwin", home: "/Users/ana", env: {} } as const;
const linux = { platform: "linux", home: "/home/ana", env: {} } as const;

// Las rutas de los otros sistemas no existen en quien corre los tests. Una prohibida se rechaza
// por serlo antes de mirar el disco; una permitida solo puede fallar porque "no está".
describe.each([
  [
    "Windows",
    windows,
    [
      "C:\\Windows",
      "c:\\WINDOWS\\Temp",
      "C:/Windows/System32",
      "C:\\Program Files\\Anime",
      "C:\\Program Files (x86)\\Anime",
      "C:\\ProgramData\\Anime",
      "C:\\Users\\Ana\\AppData",
      "C:\\Users\\Ana\\AppData\\LocalLow\\Anime",
      "E:\\Perfil\\Local\\Anime",
      "C:\\Users\\Ana\\Videos\\..\\..\\..\\Windows",
    ],
    ["Q:\\rice-anime\\Windows", "C:\\Windows.rice-anime", "C:\\Users\\Ana\\rice-anime\\AppData"],
  ],
  [
    "macOS",
    mac,
    [
      "/System",
      "/library/Anime",
      "/Applications/Anime",
      "/Users/ana/Library/Anime",
      "/Users/ana/Movies/../Library",
      "/Volumes/../System",
    ],
    ["/Users/ana/rice-anime", "/LibraryRiceAnime", "/Users/ana/rice-anime/Library"],
  ],
  [
    "Linux",
    linux,
    [
      "/etc",
      "/usr/share/anime",
      "/bin",
      "/sbin",
      "/var/anime",
      "/boot",
      "/proc/1",
      "/home/ana/../../etc/anime",
    ],
    ["/home/ana/rice-anime", "/etcetera", "/home/ana/rice-anime/etc"],
  ],
])("en %s", (_name, system, forbidden, allowed) => {
  const problemOf = async (folder: string) => {
    const check = await createFileGuard(system).checkRoot(folder);
    return check.ok ? null : check.problem;
  };

  test.each(forbidden)("rechaza %s", async (folder) => {
    expect(await problemOf(folder)).toBe("system");
  });

  test.each(allowed)("no rechaza %s por ser del sistema", async (folder) => {
    expect(await problemOf(folder)).toBe("missing");
  });
});

test.each([
  [windows, "D:\\"],
  [windows, "D:\\Anime\\.."],
  [windows, "\\\\servidor\\videos\\"],
  [mac, "/"],
  [linux, "/"],
  [linux, "/home/.."],
])("rechaza la raíz de un disco: %o %s", async (system, folder) => {
  expect(await createFileGuard(system).checkRoot(folder)).toEqual({
    ok: false,
    problem: "drive-root",
  });
});

describe("con carpetas de verdad", () => {
  const isWindows = process.platform === "win32";
  let dir: string;
  let guard: ReturnType<typeof createFileGuard>;
  /** Una carpeta del sistema que existe. */
  let system: string;

  beforeEach(async () => {
    // La real: en macOS, la temporal pasa por un enlace.
    dir = await realpath(await mkdtemp(join(tmpdir(), "rice-anime-file-guard-")));
    system = join(dir, "Windows");
    await mkdir(system);
    if (!isWindows) system = process.platform === "darwin" ? "/Library" : "/etc";
    // En Windows la temporal está en AppData: aquí, el del Usuario es otro.
    const env = { SystemRoot: system };
    guard = createFileGuard({ platform: process.platform, home: join(dir, "Ana"), env });
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  /** Un enlace a una carpeta. En Windows, una unión, que no pide permisos de administrador. */
  const link = (target: string, path: string) => symlink(target, path, "junction");

  test("acepta una carpeta en la que se puede escribir, sin dejar nada en ella", async () => {
    const folder = join(dir, "Anime");
    await mkdir(folder);

    const check = await guard.checkRoot(folder + sep);

    expect(check).toEqual({ ok: true, path: folder, freeBytes: expect.any(Number) });
    expect(check.ok && check.freeBytes).toBeGreaterThan(0);
    expect(await readdir(folder)).toEqual([]);
  });

  test("resuelve los enlaces: guarda la carpeta real", async () => {
    await mkdir(join(dir, "Anime"));
    await link(join(dir, "Anime"), join(dir, "enlace"));

    expect(await guard.checkRoot(join(dir, "enlace"))).toMatchObject({
      ok: true,
      path: join(dir, "Anime"),
    });
  });

  test("rechaza un enlace que lleva a una carpeta del sistema, también a mitad de la ruta", async () => {
    await link(system, join(dir, "enlace"));
    const [inner] = isWindows ? ["Temp"] : await readdir(system);
    if (isWindows) await mkdir(join(system, "Temp"));

    for (const folder of [join(dir, "enlace"), join(dir, "enlace", inner ?? "")]) {
      expect(await guard.checkRoot(folder)).toEqual({ ok: false, problem: "system" });
    }
  });

  test.runIf(isWindows)("reconoce una carpeta del sistema que es un enlace a otra", async () => {
    await mkdir(join(dir, "Datos", "Anime"), { recursive: true });
    await link(join(dir, "Datos"), join(dir, "ProgramData"));
    const env = { ProgramData: join(dir, "ProgramData") };
    const guard = createFileGuard({ platform: "win32", home: join(dir, "Ana"), env });

    expect(await guard.checkRoot(join(dir, "Datos", "Anime"))).toEqual({
      ok: false,
      problem: "system",
    });
  });

  test("rechaza lo que no está, o no es una carpeta", async () => {
    await writeFile(join(dir, "archivo"), "");

    for (const folder of [join(dir, "no-está"), join(dir, "archivo"), "relativa", ""]) {
      expect(await guard.checkRoot(folder)).toEqual({ ok: false, problem: "missing" });
    }
  });

  // Quien administra Linux escribe en cualquier parte.
  test.skipIf(process.getuid?.() === 0)("rechaza una en la que no se puede escribir", async () => {
    const folder = join(dir, "Privada");
    await mkdir(folder);
    if (isWindows) {
      const rule = `${userInfo().username}:(WD,AD)`;
      await promisify(execFile)("icacls", [folder, "/deny", rule]);
    } else {
      await chmod(folder, 0o500);
    }

    expect(await guard.checkRoot(folder)).toEqual({ ok: false, problem: "not-writable" });
  });
});
