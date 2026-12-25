import { execFile } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { type ElectronApplication, expect, test } from "@playwright/test";
import { testVersionDir, testVersions } from "../scripts/actualizacion-de-prueba.ts";
import { installers } from "../scripts/publicacion/archivos.ts";
import { packageVersion } from "../scripts/version.ts";
import { canUpdate, expectReady, publishTestVersion, restartToUpdate } from "./feed-de-prueba.ts";
import { callApi, distDir, expectLink, expectLogin, launch } from "./packaged-app.ts";

const run = promisify(execFile);

// Instala de verdad, y cambia qué programa abre los enlaces. Solo en una máquina de GitHub, que se
// tira al terminar.
const isDisposable = process.env.GITHUB_ACTIONS === "true" && process.platform === "linux";
test.skip(!isDisposable, "Los paquetes de Linux solo se prueban en GitHub Actions");
test.describe.configure({ mode: "serial" });

const artifact = (kind: "deb" | "appImage") =>
  join(distDir, installers(packageVersion(process.env))[kind]);
const handler = async () =>
  (await run("xdg-mime", ["query", "default", "x-scheme-handler/rice-anime"])).stdout.trim();
const xdgOpen = (link: string) => run("xdg-open", [link]);

let app: ElectronApplication | undefined;
async function closeApp() {
  await app?.close();
  app = undefined;
}
test.afterAll(closeApp);

test.describe("el .deb", () => {
  const program = "/opt/rice-anime/rice-anime";
  const entry = "/usr/share/applications/rice-anime.desktop";
  const autostart = join(homedir(), ".config/autostart/rice-anime.desktop");

  test("se instala con sus dependencias, y deja la app en el menú y en la terminal", async () => {
    test.setTimeout(300_000);
    await run("sudo", ["apt-get", "install", "-y", artifact("deb")], {
      maxBuffer: 64 * 1024 * 1024,
    });

    expect((await run("sh", ["-c", "command -v rice-anime"])).stdout.trim()).toBe(
      "/usr/bin/rice-anime",
    );
    await run("desktop-file-validate", [entry]);
    const lines = readFileSync(entry, "utf8").split("\n");
    expect(lines).toContain(`Exec=${program} %U`);
    expect(lines).toContain("MimeType=x-scheme-handler/rice-anime;");
  });

  test("los enlaces quedan asociados antes de abrirla por primera vez", async () => {
    expect(await handler()).toBe("rice-anime.desktop");
  });

  test("la app instalada abre en el login, con el sandbox de Chromium", async () => {
    app = await launch(program);
    await expectLogin(app);
    expect(await app.evaluate(({ app }) => app.commandLine.hasSwitch("no-sandbox"))).toBe(false);
  });

  test("un enlace rice-anime:// que abre el sistema le llega a la app", async () => {
    if (!app) throw new Error("La app no está abierta");
    await expectLink(app, xdgOpen);
  });

  test("al desinstalarlo se van la app y su .desktop, y el autoarranque queda sin efecto", async () => {
    if (!app) throw new Error("La app no está abierta");
    await callApi(app, "setAutostart", true);
    expect(readFileSync(autostart, "utf8").split("\n")).toContain(`TryExec=${program}`);
    await closeApp();

    await run("sudo", ["apt-get", "remove", "-y", "rice-anime"]);

    for (const path of [entry, dirname(program), "/usr/bin/rice-anime"]) {
      expect(existsSync(path), path).toBe(false);
    }
    // Un paquete no toca las carpetas personales: esto es lo que hay que borrar a mano.
    expect(existsSync(autostart)).toBe(true);
  });
});

test.describe("la AppImage", () => {
  const file = join(homedir(), "Aplicaciones/rice-anime.AppImage");
  const entry = join(homedir(), ".local/share/applications/rice-anime-appimage.desktop");

  test("abre en el login sin instalar nada", async () => {
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(artifact("appImage"), file);
    chmodSync(file, 0o755);

    app = await launch(file);

    await expectLogin(app);
    expect(await app.evaluate(() => process.env.APPIMAGE)).toBe(file);
    // Lo escribe el `.deb` en la carpeta que comparten, y electron-updater la tomaría por uno.
    const resources = await app.evaluate(() => process.resourcesPath);
    expect(existsSync(join(resources, "app-update.yml"))).toBe(true);
    expect(existsSync(join(resources, "package-type"))).toBe(false);
  });

  test("se asocia ella misma a los enlaces rice-anime://, y le llegan", async () => {
    if (!app) throw new Error("La app no está abierta");
    await run("desktop-file-validate", [entry]);
    expect(await handler()).toBe("rice-anime-appimage.desktop");
    await expectLink(app, xdgOpen);
    await closeApp();
  });

  test("si se mueve a una carpeta con espacios, al abrirla los enlaces la siguen", async () => {
    const moved = join(homedir(), "Mis programas/rice anime.AppImage");
    mkdirSync(dirname(moved), { recursive: true });
    renameSync(file, moved);

    app = await launch(moved);
    await expectLogin(app);

    await run("desktop-file-validate", [entry]);
    // Como lo abren GNOME y los navegadores.
    await expectLink(app, (link) => run("gio", ["open", link]));
  });

  test("se actualiza sola a la versión publicada, y solo cuando se le permite", async () => {
    test.skip(!canUpdate, "No se empaquetaron otras versiones");
    test.setTimeout(300_000);
    await closeApp();
    const [before, version] = testVersions;
    const name = (version: string) => installers(version).appImage;
    const dir = join(homedir(), "Actualizable");
    const [old, updated] = [join(dir, name(before)), join(dir, name(version))];
    mkdirSync(dir, { recursive: true });
    copyFileSync(join(testVersionDir(before), name(before)), old);
    chmodSync(old, 0o755);
    /** Las AppImage montadas: el nombre del archivo y su carpeta. */
    const mounts = () =>
      readFileSync("/proc/mounts", "utf8")
        .split("\n")
        .map((line) => line.split(" "))
        .filter(([, folder]) => folder?.includes("/.mount_"));
    /**
     * Los procesos principales de la app que corren desde esa AppImage. Se reconocen por su ejecutable:
     * al terminar de arrancar, la app reescribe sus argumentos y deja en blanco sus variables.
     */
    const running = (name: string) => {
      const programs = mounts()
        .filter(([source]) => source === name)
        .map(([, folder]) => `${folder}/rice-anime`);
      return readdirSync("/proc").filter((pid) => {
        try {
          return (
            programs.includes(readlinkSync(`/proc/${pid}/exe`)) &&
            !readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("--type=")
          );
        } catch {
          // No es un proceso, es de otro usuario o acaba de terminar.
          return false;
        }
      });
    };

    /** Espera a que haya tantas abiertas. Si no, dice qué hay en su lugar. */
    const expectRunning = async (name: string, count: number) => {
      try {
        await expect.poll(() => running(name), { timeout: 60_000 }).toHaveLength(count);
      } catch (error) {
        const { stdout } = await run("ps", ["-eo", "pid,ppid,stat,etimes,args"]);
        const processes = stdout.split("\n").filter((line) => /rice-anime|AppImage/.test(line));
        throw new Error(
          [
            `Se esperaban ${count} apps abiertas desde ${name}`,
            `En ${dir}:`,
            ...readdirSync(dir),
            "Procesos:",
            ...processes.map((line) => line.slice(0, 300)),
          ].join("\n"),
          { cause: error },
        );
      }
    };

    const unpublish = await publishTestVersion(version);
    try {
      app = await launch(old);
      await expectReady(app, version);
      // Salir no la instala.
      await closeApp();
      expect(readdirSync(dir)).toEqual([name(before)]);

      app = await launch(old);
      await expectReady(app, version);
      await restartToUpdate(app);
      app = undefined;
    } finally {
      unpublish();
    }

    // Ocupa el sitio de la anterior, con el nombre de la suya, y se abre sola una vez.
    await expectRunning(name(version), 1);
    expect(readdirSync(dir)).toEqual([name(version)]);
    // Montada, la anterior seguiría ocupando su sitio en el disco.
    await expect.poll(() => mounts().map(([source]) => source)).toEqual([name(version)]);
    const entryLines = () => readFileSync(entry, "utf8");
    await expect.poll(entryLines).toContain(name(version));

    for (const pid of running(name(version))) process.kill(Number(pid));
    await expectRunning(name(version), 0);
    app = await launch(updated);
    expect((await callApi(app, "getActualizaciones")).version).toBe(version);
  });
});
