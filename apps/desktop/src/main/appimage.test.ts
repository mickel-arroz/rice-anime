import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installAppImageLinks } from "./appimage.ts";

let home: string;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "rice-anime-appimage-"));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(home, { recursive: true, force: true });
});

const mount = "/tmp/.mount_rice01";
const open = (appImage: string, env: NodeJS.ProcessEnv = {}) =>
  installAppImageLinks({
    execPath: `${mount}/rice-anime`,
    env: { APPIMAGE: appImage, APPDIR: mount, ...env },
    home,
  });
const applications = () => join(home, ".local/share/applications");
const lines = async (folder = applications()) =>
  (await readFile(join(folder, "rice-anime-appimage.desktop"), "utf8")).split("\n");

test("una AppImage deja un .desktop con el que el escritorio le entrega sus enlaces", async () => {
  expect(open("/home/ana/rice-anime.AppImage")).toBe("rice-anime-appimage.desktop");

  expect(await lines()).toEqual([
    "[Desktop Entry]",
    "Type=Application",
    "Name=rice-anime",
    "Exec=/home/ana/rice-anime.AppImage %u",
    // Si se borra la AppImage, los escritorios dejan de ofrecerlo.
    "TryExec=/home/ana/rice-anime.AppImage",
    "Terminal=false",
    "NoDisplay=true",
    "MimeType=x-scheme-handler/rice-anime;",
    "",
  ]);
});

test("si la AppImage cambió de sitio, al abrirla se corrige", async () => {
  open("/home/ana/Descargas/rice-anime.AppImage");
  open("/home/ana/apps/rice-anime.AppImage");

  expect(await lines()).toContain("Exec=/home/ana/apps/rice-anime.AppImage %u");
  expect(await readdir(applications())).toEqual(["rice-anime-appimage.desktop"]);
});

test("una ruta con espacios va entre comillas en Exec, y tal cual en TryExec", async () => {
  open(String.raw`/home/ana/mis 50% \apps/rice.AppImage`);

  expect(await lines()).toContain(String.raw`Exec="/home/ana/mis 50%% \\\\apps/rice.AppImage" %u`);
  expect(await lines()).toContain(String.raw`TryExec=/home/ana/mis 50% \\apps/rice.AppImage`);
});

test("respeta XDG_DATA_HOME, salvo que no sea una ruta absoluta", async () => {
  const data = join(home, "datos");
  open("/a.AppImage", { XDG_DATA_HOME: data });
  expect(await readdir(home)).toEqual(["datos"]);
  expect(await lines(join(data, "applications"))).toContain("TryExec=/a.AppImage");

  open("/a.AppImage", { XDG_DATA_HOME: "relativa" });
  expect(await lines()).toContain("TryExec=/a.AppImage");
});

test("lo que no es una AppImage no escribe nada, aunque se abra desde otra", async () => {
  const result = installAppImageLinks({
    execPath: "/opt/rice-anime/rice-anime",
    env: { APPIMAGE: "/apps/terminal.AppImage", APPDIR: "/tmp/.mount_terminal" },
    home,
  });

  expect(result).toBeNull();
  expect(await readdir(home)).toEqual([]);
});

test("si no se puede escribir, lo anota y la app abre igual", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await mkdir(join(home, ".local/share"), { recursive: true });
  await writeFile(applications(), "no es una carpeta");

  expect(open("/a.AppImage")).toBeNull();
  expect(error).toHaveBeenCalledOnce();
});

test.runIf(process.platform === "linux")(
  "se vuelve a abrir cuando la anterior ya salió, aunque nadie recoja su proceso",
  async () => {
    const [file, log] = [join(home, "rice anime.AppImage"), join(home, "log")];
    await writeFile(file, `#!/bin/sh\nprintf 'abre <%s>\\n' "$@" >> '${log}'\n`, { mode: 0o755 });
    const old = `
      import { appendFileSync } from "node:fs";
      import { reopenAppImage } from ${JSON.stringify(join(import.meta.dirname, "appimage.ts"))};
      reopenAppImage(${JSON.stringify(file)}, ["--flag", "con espacios"]);
      setTimeout(() => appendFileSync(${JSON.stringify(log)}, "sale\\n"), 1_000);
    `;
    // `sleep` ocupa el sitio de quien la abrió, y no recoge a sus hijos: queda como zombi.
    const opener = spawn("sh", [
      "-c",
      '"$0" --input-type=module -e "$1" & exec sleep 60',
      process.execPath,
      old,
    ]);
    try {
      await expect
        .poll(() => readFile(log, "utf8").catch(() => ""))
        .toBe("sale\nabre <--flag>\nabre <con espacios>\n");
    } finally {
      opener.kill();
    }
  },
);
