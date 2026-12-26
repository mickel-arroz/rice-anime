import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  open as openFile,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join, sep } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createFileGuard as create, type FileGuardOptions } from "./file-guard.ts";

vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();
  return { ...original, open: vi.fn(original.open), realpath: vi.fn(original.realpath) };
});

/** Comprobar una carpeta no guarda nada: ese archivo no se llega a crear. */
const createFileGuard = (
  system: Omit<FileGuardOptions, "createdFile" | "appFolders"> & { appFolders?: string[] },
) =>
  create({
    createdFile: join(tmpdir(), "rice-anime-no-se-crea.json"),
    appFolders: [],
    ...system,
  });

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

  test("rechaza las carpetas de la propia app, aunque estén en otro sitio por un enlace", async () => {
    await mkdir(join(dir, "Otro disco", "Anime"), { recursive: true });
    await link(join(dir, "Otro disco"), join(dir, "datos"));
    const guard = createFileGuard({
      platform: process.platform,
      home: join(dir, "Ana"),
      env: {},
      appFolders: [join(dir, "datos")],
    });

    for (const folder of [join(dir, "datos", "Anime"), join(dir, "Otro disco", "Anime")]) {
      expect(await guard.checkRoot(folder)).toEqual({ ok: false, problem: "app" });
    }
    expect(await guard.checkRoot(dir)).toMatchObject({ ok: true });
  });

  test("dice que es de la app aunque esté dentro de una del sistema, como en Windows", async () => {
    const home = join(dir, "Ana");
    const datos = join(home, process.platform === "win32" ? "AppData" : "Library", "rice-anime");
    await mkdir(join(datos, "Anime"), { recursive: true });
    const guard = createFileGuard({
      platform: process.platform === "win32" ? "win32" : "darwin",
      home,
      env: {},
      appFolders: [datos],
    });

    expect(await guard.checkRoot(join(datos, "Anime"))).toEqual({ ok: false, problem: "app" });
    expect(await guard.checkRoot(join(datos, ".."))).toEqual({ ok: false, problem: "system" });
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

  describe("en la Carpeta raíz", () => {
    let folder: string;
    const open = async (guard: Pick<ReturnType<typeof create>, "openRoot">) => {
      const opened = await guard.openRoot(folder);
      if (!opened.ok) throw new Error(opened.problem);
      return opened.root;
    };
    /** Como si la app se volviera a abrir: recuerda lo que creó. */
    const openAgain = () => {
      const env = { SystemRoot: system };
      const home = join(dir, "Ana");
      const createdFile = join(dir, "creados.json");
      return open(create({ platform: process.platform, home, env, createdFile, appFolders: [] }));
    };
    const bytes = (text: string) => new TextEncoder().encode(text);

    beforeEach(async () => {
      folder = join(dir, "Anime");
      await mkdir(folder);
    });

    /** Escribe un archivo entero, como una Descarga. */
    async function save(name: string, text: string) {
      const root = await openAgain();
      await root.createFolder("Karin");
      const partial = await root.openPartial("Karin", "07.part");
      await partial.write(bytes(text), 0);
      const saved = await partial.finish(name, bytes(text).length);
      if (!saved) throw new Error("No quedó entero");
      return saved;
    }

    test("escribe en un archivo parcial y al terminar le da su nombre", async () => {
      const root = await openAgain();
      expect(await root.createFolder("Karin")).toBe(true);
      const partial = await root.openPartial("Karin", "07.part");
      await partial.write(bytes("vi"), 0);
      await partial.write(bytes("deo"), 2);
      expect(await readdir(join(folder, "Karin"))).toEqual(["07.part"]);

      const path = join(folder, "Karin", "07.mp4");
      expect(await partial.finish("07.mp4", 5)).toEqual({ path, sizeBytes: 5 });
      expect(await readdir(join(folder, "Karin"))).toEqual(["07.mp4"]);
      expect(await readFile(path, "utf8")).toBe("video");
      expect(await root.listFolders()).toEqual(["Karin"]);
      expect(await root.listFiles("Karin")).toEqual([{ name: "07.mp4", path, sizeBytes: 5 }]);
    });

    test("no sobrescribe un archivo que la app no creó", async () => {
      await mkdir(join(folder, "Karin"));
      const own = join(folder, "Karin", "07.mp4");
      await writeFile(own, "del Usuario");

      await expect(save("07.mp4", "video")).rejects.toMatchObject({ problem: "foreign-file" });
      expect(await readFile(own, "utf8")).toBe("del Usuario");
    });

    test("tampoco un parcial que no creó, ni uno que ocupó el lugar del suyo", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      const partial = join(folder, "Karin", "07.part");
      await writeFile(partial, "del Usuario");
      await expect(root.openPartial("Karin", "07.part")).rejects.toMatchObject({
        problem: "foreign-file",
      });

      await rm(partial);
      const { path } = await save("07.mp4", "video");
      await rename(path, join(dir, "movido.mp4"));
      // Se escribe con otro nombre: Windows recuerda un rato la fecha del que se llamaba igual.
      await writeFile(join(dir, "otro.mp4"), "del Usuario");
      await rename(join(dir, "otro.mp4"), path);
      await expect(save("07.mp4", "otra vez")).rejects.toMatchObject({ problem: "foreign-file" });
      expect(await readFile(path, "utf8")).toBe("del Usuario");
    });

    test("si murió justo antes de crear uno, no toma por suyo el que haya después", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      const partial = join(folder, "Karin", "07.part");
      const never = new Promise<never>(() => {});
      const died = vi.fn(() => never);
      vi.mocked(openFile).mockImplementationOnce(died);
      root.openPartial("Karin", "07.part");
      await vi.waitFor(() => expect(died).toHaveBeenCalled());

      const foreign = { problem: "foreign-file" };
      const openPartial = async () => (await openAgain()).openPartial("Karin", "07.part");
      await writeFile(partial, "del Usuario");
      await expect(openPartial()).rejects.toMatchObject(foreign);
      expect(await readFile(partial, "utf8")).toBe("del Usuario");
      // Vacío, pero de otro momento.
      await writeFile(partial, "");
      const later = new Date(Date.now() + 60_000);
      await utimes(partial, later, later);
      await expect(openPartial()).rejects.toMatchObject(foreign);
    });

    test("tampoco toma por suyo uno vacío que ya estaba", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      await writeFile(join(folder, "Karin", "07.part"), "");
      for (const again of [root, await openAgain()]) {
        await expect(again.openPartial("Karin", "07.part")).rejects.toMatchObject({
          problem: "foreign-file",
        });
      }
    });

    test("vuelve a escribir los que creó, también después de reabrir la app", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      const partial = await root.openPartial("Karin", "07.part");
      await partial.write(bytes("a medias"), 0);
      await partial.close();

      const { path } = await save("07.mp4", "video");
      expect(await readFile(path, "utf8")).toBe("video");
      await save("07.mp4", "nuevo");
      expect(await readFile(path, "utf8")).toBe("nuevo");
    });

    test("al reemplazar uno que creó, el bueno sigue entero hasta que está el nuevo", async () => {
      const { path } = await save("07.mp4", "video");
      const sizes = new Set<number>();
      let isDone = false;
      const saving = save("07.mp4", "nuevo").finally(() => {
        isDone = true;
      });
      while (!isDone) {
        sizes.add(statSync(path).size);
        await new Promise(setImmediate);
      }
      await saving;

      expect([...sizes]).toEqual([5]);
      expect(await readFile(path, "utf8")).toBe("nuevo");
    });

    test("sabe cuáles creó, y no confunde uno que ocupó su lugar", async () => {
      const { path } = await save("07.mp4", "video");
      await writeFile(join(folder, "Karin", "08.mp4"), "del Usuario");
      const root = await openAgain();
      expect(await root.isOwn("Karin", "07.mp4")).toBe(true);
      expect(await root.isOwn("Karin", "08.mp4")).toBe(false);

      await rename(path, join(dir, "movido.mp4"));
      expect(await root.isOwn("Karin", "07.mp4")).toBe(false);
      await writeFile(join(dir, "otro.mp4"), "del Usuario");
      await rename(join(dir, "otro.mp4"), path);
      expect(await root.isOwn("Karin", "07.mp4")).toBe(false);
    });

    test("encuentra lo que dejó a medias y lo sigue donde iba, también después de reabrir la app", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      expect(await root.findPartial("Karin", "07.part")).toBeNull();
      const partial = await root.openPartial("Karin", "07.part");
      await partial.write(bytes("a medias"), 0);
      await partial.close();

      const left = await (await openAgain()).findPartial("Karin", "07.part");
      expect(left?.sizeBytes).toBe(8);
      expect(await left?.read(2, 6)).toEqual(bytes("medias"));
      expect(await left?.read(2, 100)).toEqual(bytes("medias"));
      expect(await left?.read(2, 3)).toEqual(bytes("med"));
      const opened = await left?.open();
      await opened?.write(bytes(" y entero"), 8);
      const path = join(folder, "Karin", "07.mp4");
      expect(await opened?.finish("07.mp4", 17)).toEqual({ path, sizeBytes: 17 });
      expect(await readFile(path, "utf8")).toBe("a medias y entero");
    });

    test("reserva el tamaño del archivo y escribe cada trozo en su sitio, en cualquier orden", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      const partial = await root.openPartial("Karin", "07.part");
      await partial.reserve(9);
      const left = await root.findPartial("Karin", "07.part");
      expect(left?.sizeBytes).toBe(9);
      await Promise.all([
        partial.write(bytes("ulo"), 6),
        partial.write(bytes("Epi"), 0),
        partial.write(bytes("tít"), 2),
      ]);
      await partial.write(bytes("Capít"), 0);
      await partial.sync();
      expect(await partial.finish("07.mp4", 9)).toMatchObject({ sizeBytes: 9 });
      expect(await readFile(join(folder, "Karin", "07.mp4"), "utf8")).toBe("Capítulo");
    });

    test("no sigue un parcial que no creó", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      await writeFile(join(folder, "Karin", "07.part"), "del Usuario");

      expect(await root.findPartial("Karin", "07.part")).toBeNull();
    });

    describe("si algo cambia en el disco a mitad de una Descarga", () => {
      const outside = () => join(dir, "Fuera");
      /** Un parcial a medias, y su carpeta lista para que algo cambie. */
      async function leaveHalf() {
        const root = await openAgain();
        await root.createFolder("Karin");
        const partial = await root.openPartial("Karin", "07.part");
        await partial.write(bytes("a medias"), 0);
        await partial.close();
        const left = await root.findPartial("Karin", "07.part");
        if (!left) throw new Error("No quedó a medias");
        return { root, partial, left };
      }
      /** La carpeta del Anime pasa a otro sitio, y en el suyo queda un enlace. */
      async function moveOutside() {
        await rename(join(folder, "Karin"), outside());
        await link(outside(), join(folder, "Karin"));
      }
      /** En el lugar del parcial aparece un archivo ajeno que pesa lo mismo. */
      async function swapPartial() {
        const path = join(folder, "Karin", "07.part");
        await rename(path, join(dir, "movido.part"));
        await writeFile(join(dir, "otro.part"), "de otro.");
        await rename(join(dir, "otro.part"), path);
        return path;
      }

      test("no lee ni sigue un parcial cuya carpeta ya lleva fuera", async () => {
        const { left } = await leaveHalf();
        await moveOutside();

        await expect(left.read(2, 6)).rejects.toMatchObject({ problem: "foreign-file" });
        await expect(left.open()).rejects.toMatchObject({ problem: "foreign-file" });
        expect(await readFile(join(outside(), "07.part"), "utf8")).toBe("a medias");
      });

      test("no le da su nombre a un archivo que quedó fuera", async () => {
        const { partial } = await leaveHalf();
        await moveOutside();

        await expect(partial.finish("07.mp4", 8)).rejects.toMatchObject({
          problem: "foreign-file",
        });
        expect(await readdir(outside())).toEqual(["07.part"]);
      });

      test("no toca el archivo ajeno que ocupó el lugar del parcial", async () => {
        const { root, partial, left } = await leaveHalf();
        const path = await swapPartial();

        const foreign = { problem: "foreign-file" };
        await expect(left.read(2, 6)).rejects.toMatchObject(foreign);
        await expect(left.open()).rejects.toMatchObject(foreign);
        await expect(root.openPartial("Karin", "07.part")).rejects.toMatchObject(foreign);
        await expect(partial.finish("07.mp4", 8)).rejects.toMatchObject(foreign);
        expect(await readFile(path, "utf8")).toBe("de otro.");
        expect(await readdir(join(folder, "Karin"))).toEqual(["07.part"]);
      });
    });

    test("si no pesa lo que debe, no le da su nombre", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      const partial = await root.openPartial("Karin", "07.part");
      await partial.write(bytes("vid"), 0);

      expect(await partial.finish("07.mp4", 5)).toBeNull();
      expect(await readdir(join(folder, "Karin"))).toEqual(["07.part"]);
    });

    test("no sale de la Carpeta raíz con el nombre de una carpeta ni de un archivo", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      const outside = ["..", ".", "", "../fuera", "a/b", join(dir, "fuera"), "a\\b", "a:b"];

      for (const name of outside) {
        await expect(root.createFolder(name)).rejects.toThrow();
        await expect(root.openPartial(name, "07.part")).rejects.toThrow();
        await expect(root.openPartial("Karin", name)).rejects.toThrow();
        await expect(root.listFiles(name)).rejects.toThrow();
        const partial = await root.openPartial("Karin", "07.part");
        await expect(partial.finish(name, 0)).rejects.toThrow();
      }
      expect((await readdir(dir)).sort()).toEqual(["Anime", "Windows", "creados.json"].sort());
      expect(await readdir(folder)).toEqual(["Karin"]);
    });

    test("no entra en una carpeta que es un enlace a otra de fuera", async () => {
      await mkdir(join(dir, "Fuera"));
      await mkdir(join(folder, "Dentro"));
      await link(join(dir, "Fuera"), join(folder, "Karin"));
      await link(join(folder, "Dentro"), join(folder, "Naruto"));
      const root = await openAgain();

      expect((await root.listFolders()).sort()).toEqual(["Dentro", "Naruto"]);
      expect(await root.createFolder("Karin")).toBe(false);
      await expect(root.openPartial("Karin", "07.part")).rejects.toThrow();
      await expect(root.listFiles("Karin")).rejects.toThrow();
      expect(await readdir(join(dir, "Fuera"))).toEqual([]);
    });

    test("un archivo con el nombre de la carpeta no se toca", async () => {
      await writeFile(join(folder, "Karin"), "del Usuario");
      const root = await openAgain();

      expect(await root.createFolder("Karin")).toBe(false);
      expect(await readFile(join(folder, "Karin"), "utf8")).toBe("del Usuario");
    });

    test("si la carpeta se está borrando dice que no está, aunque Windows responda EBADF", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      vi.mocked(realpath).mockRejectedValueOnce(
        Object.assign(new Error("EBADF: bad file descriptor, realpath"), { code: "EBADF" }),
      );

      await expect(root.listFiles("Karin")).rejects.toMatchObject({ problem: "missing" });
    });

    test("si la carpeta desaparece lo dice", async () => {
      const root = await openAgain();
      await root.createFolder("Karin");
      await rm(folder, { recursive: true });

      await expect(root.openPartial("Karin", "07.part")).rejects.toMatchObject({
        problem: "missing",
      });
    });

    test.runIf(isWindows)("rechaza una ruta demasiado larga para Windows", async () => {
      folder = join(folder, "x".repeat(255 - folder.length - 12));
      await mkdir(folder);
      const root = await openAgain();

      await expect(root.createFolder("Un nombre largo")).rejects.toMatchObject({
        problem: "path-too-long",
      });
      expect(await readdir(folder)).toEqual([]);
    });
  });
});
