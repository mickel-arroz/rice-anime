import { execFile, spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { type ElectronApplication, expect, test } from "@playwright/test";
import { testVersions } from "../scripts/actualizacion-de-prueba.ts";
import { leerFirma } from "../scripts/firma/certificado-de-prueba.ts";
import { powershell } from "../scripts/powershell.ts";
import { installers } from "../scripts/publicacion/archivos.ts";
import { packageVersion } from "../scripts/version.ts";
import {
  canUpdate,
  expectReady,
  publishTestVersion,
  restartToUpdate,
  searchInTestFeed,
} from "./feed-de-prueba.ts";
import { callApi, distDir, expectLink, expectLogin, launch } from "./packaged-app.ts";

const run = promisify(execFile);

// Instala de verdad: cambia el registro, los accesos y el inicio con el sistema. Solo en una máquina
// de GitHub, que se tira al terminar.
const isDisposable = process.env.GITHUB_ACTIONS === "true" && process.platform === "win32";
test.skip(!isDisposable, "El instalador solo se prueba en un Windows de GitHub Actions");
test.describe.configure({ mode: "serial" });

// La consola de GitHub Actions es PowerShell 7, y con sus módulos falla el de Windows, que el desinstalador
// usa para cerrar los programas de la app. Quien la usa la abre desde el Explorador, sin esto.
delete process.env.PSModulePath;

const folder = join(process.env.LOCALAPPDATA ?? "", "Programs", "rice-anime");
const program = join(folder, "rice-anime.exe");
const dataFolder = join(process.env.APPDATA ?? "", "rice-anime");
const updaterCache = join(process.env.LOCALAPPDATA ?? "", "rice-anime-updater");

const installer = () => {
  const name = installers(packageVersion(process.env)).windows;
  expect(readdirSync(distDir)).toContain(name);
  return join(distDir, name);
};

/**
 * Instala en silencio. Muchas pruebas la abren como lo hace Windows, sin poder decirle que no salga a la
 * red: lo que instala busca versiones en esta máquina, donde solo las hay si alguna prueba las publica.
 */
async function install(args: string[] = []) {
  await run(installer(), [...args, "/S"]);
  searchInTestFeed(join(folder, "resources"));
}

/** Lo que Windows muestra para desinstalar la app, en PowerShell. */
const uninstallEntriesIn = (hive: string) =>
  `@(Get-ItemProperty '${hive}:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like 'rice-anime*' })`;
const uninstallEntries = uninstallEntriesIn("HKCU");

/** Cuántas ventanas de la app se ven. */
const visibleWindows = async () =>
  Number(
    await powershell(
      "@(Get-Process rice-anime -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0).Count",
    ),
  );

/** Con qué argumentos corre la app: el proceso principal, y no los de Chromium. */
const runningCommands = () =>
  powershell(
    `Get-CimInstance Win32_Process -Filter "Name = 'rice-anime.exe'" | Where-Object CommandLine -notlike '*--type=*' | ForEach-Object CommandLine`,
  );

/** Como la arranca Windows: con la línea entera, tal como está anotada. */
const runCommand = (command: string) =>
  spawn(command, { shell: true, detached: true, stdio: "ignore" }).unref();

let app: ElectronApplication | undefined;
test.afterAll(async () => {
  await app?.close();
  if (isDisposable)
    await powershell("Stop-Process -Name rice-anime -Force -ErrorAction Ignore; exit 0");
});

test("se instala solo para el Usuario, sin pedir permisos de administrador", async () => {
  const file = installer();
  // Lo que Windows mira para decidir si pide permisos.
  expect(readFileSync(file).toString("latin1")).toContain(
    'requestedExecutionLevel level="asInvoker"',
  );

  await install();

  expect(existsSync(program)).toBe(true);
  const installed = (hive: string) => powershell(`${uninstallEntriesIn(hive)}.Count`);
  expect(await installed("HKCU")).toBe("1");
  expect(await installed("HKLM")).toBe("0");
});

test("el desinstalador lleva la misma firma que la app", async () => {
  expect(await leerFirma(join(folder, "Uninstall rice-anime.exe"))).toEqual(
    await leerFirma(program),
  );
});

for (const [place, special] of [
  ["el menú Inicio", "Programs"],
  ["el escritorio", "Desktop"],
] as const) {
  test(`deja un acceso en ${place} que abre la app instalada`, async () => {
    const shortcut = await powershell(`
      $folder = [Environment]::GetFolderPath('${special}')
      $target = (New-Object -ComObject WScript.Shell).CreateShortcut("$folder\\rice-anime.lnk").TargetPath
      $item = (New-Object -ComObject Shell.Application).Namespace($folder).ParseName('rice-anime.lnk')
      "$target|$($item.ExtendedProperty('System.AppUserModel.ID'))"
    `);
    expect(shortcut).toBe(`${program}|io.github.mickel-arroz.rice-anime`);
  });
}

test("los enlaces rice-anime:// quedan asociados antes de abrirla por primera vez", async () => {
  const command = await powershell(
    "(Get-Item 'HKCU:\\Software\\Classes\\rice-anime\\shell\\open\\command').GetValue('')",
  );
  expect(command).toBe(`"${program}" "%1"`);
});

test("la app instalada abre en el login, con sus datos en su propia carpeta", async () => {
  app = await launch(program);
  await expectLogin(app);
  expect(await app.evaluate(({ app }) => app.getPath("userData"))).toBe(dataFolder);
});

test("un enlace rice-anime:// que abre Windows le llega a la app", async () => {
  if (!app) throw new Error("La app no está abierta");
  await expectLink(app, (link) => powershell(`Start-Process '${link}'`));
});

test("«Iniciar con el sistema» arranca la app instalada sin mostrar la ventana", async () => {
  if (!app) throw new Error("La app no está abierta");
  expect(await callApi(app, "setAutostart", true)).toBe("saved");
  const command = await powershell(
    "(Get-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').GetValue('rice-anime')",
  );
  expect(command.replaceAll('"', "")).toBe(`${program} --hidden`);
  await app.close();
  app = undefined;
  await expect.poll(runningCommands).toBe("");

  runCommand(command);
  await expect.poll(runningCommands).toContain("--hidden");
  // Lo que tardaría de sobra en mostrarse, si se fuera a mostrar.
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  expect(await runningCommands()).toContain("--hidden");
  expect(await visibleWindows()).toBe(0);

  // Al abrirla a mano sí se ve: la comprobación de antes no pasaba por no saber mirar.
  runCommand(`"${program}"`);
  await expect.poll(visibleWindows).toBe(1);
});

/** Una Carpeta raíz con un Episodio, uno a medias y algo del Usuario. */
const carpetaRaiz = join(process.env.USERPROFILE ?? "", "Videos", "Anime de prueba");
const suyos = ["Faro de Sal/01.mp4", "Faro de Sal/02.part", "Faro de Sal/notas.txt"];

const write = (path: string, content: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
};
const expectCarpetaRaizIntacta = () => {
  for (const name of suyos) expect(readFileSync(join(carpetaRaiz, name), "utf8")).toBe(name);
};

const runKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const approvedKey =
  "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";

/** Lo que la app deja en Windows fuera de sus carpetas, y sigue ahí. */
const leftInWindows = async () =>
  JSON.parse(
    await powershell(`
      $found = @()
      foreach ($special in 'Programs', 'Desktop') {
        if (Test-Path "$([Environment]::GetFolderPath($special))\\rice-anime.lnk") { $found += $special }
      }
      if ((Get-Item '${runKey}').GetValue('rice-anime')) { $found += 'inicio' }
      if ((Test-Path '${approvedKey}') -and (Get-Item '${approvedKey}').GetValue('rice-anime')) { $found += 'inicio permitido' }
      if (Test-Path 'HKCU:\\Software\\Classes\\rice-anime') { $found += 'enlaces' }
      if (${uninstallEntries}.Count) { $found += 'desinstalador' }
      ConvertTo-Json -Compress $found
    `),
  ) as string[];
const everything = [
  "Programs",
  "Desktop",
  "inicio",
  "inicio permitido",
  "enlaces",
  "desinstalador",
];

/** Desinstala como lo hace Windows: con lo que anotó el instalador. */
const startUninstall = async (value: "UninstallString" | "QuietUninstallString") =>
  runCommand(await powershell(`${uninstallEntries}[0].${value}`));

/** NSIS lee `/D=` y `_?=` hasta el final de la línea, y no admite comillas. */
const runRaw = (file: string, args: string[]) =>
  run(file, args, { windowsVerbatimArguments: true });

/** El desinstalador sigue desde una copia suya: que termine el que se llamó no dice nada. */
const expectUninstalled = async () => {
  await expect.poll(leftInWindows, { timeout: 90_000 }).toEqual([]);
  expect(existsSync(folder)).toBe(false);
};

const buttons = { ok: 1, onlyOk: 2, yes: 6, no: 7 };
/** Responde al cuadro de Windows que contiene ese texto. Falla si no aparece. */
const answer = (text: string, button: keyof typeof buttons) =>
  powershell(
    `& '${join(import.meta.dirname, "answer-dialog.ps1")}' -Text '${text}' -Button ${buttons[button]}`,
  );

test.describe("al actualizar y desinstalar", () => {
  test.beforeEach(() => test.setTimeout(300_000));

  test("actualizar conserva el inicio, los enlaces, los accesos y los datos", async () => {
    for (const name of suyos) write(join(carpetaRaiz, name), name);
    write(join(dataFolder, "marca.txt"), "datos");
    write(join(updaterCache, "pending", "marca.txt"), "descargada");
    // Un enlace que alguien dejó en la carpeta del programa.
    symlinkSync(carpetaRaiz, join(folder, "enlace"), "junction");
    // Lo que anota Windows al permitirlo en el Administrador de tareas.
    await powershell(`
      if (-not (Test-Path '${approvedKey}')) { New-Item -Force '${approvedKey}' | Out-Null }
      New-ItemProperty -Force -Path '${approvedKey}' -Name rice-anime -PropertyType Binary -Value ([byte[]](2,0,0,0,0,0,0,0,0,0,0,0)) | Out-Null
    `);
    expect(await leftInWindows()).toEqual(everything);
    expect(await runningCommands()).not.toBe("");

    // Con la app abierta, y con los argumentos de electron-updater.
    await install(["--updated"]);

    expect(existsSync(program)).toBe(true);
    expect(await leftInWindows()).toEqual(everything);
    expect(readFileSync(join(dataFolder, "marca.txt"), "utf8")).toBe("datos");
    expect(existsSync(join(updaterCache, "pending", "marca.txt"))).toBe(true);
    expectCarpetaRaizIntacta();
  });

  test("se actualiza sola a la versión publicada, y solo cuando se le permite", async () => {
    test.skip(!canUpdate, "No se empaquetó otra versión");
    const [version] = testVersions;
    const versionInstalled = () =>
      powershell(
        // Mientras se instala, no está.
        `(Get-Item '${program}' -ErrorAction Ignore).VersionInfo.ProductVersion`,
      );
    const before = await versionInstalled();
    const unpublish = await publishTestVersion(version);
    try {
      app = await launch(program);
      await expectReady(app, version);

      // Salir no la instala.
      await app.close();
      await expect.poll(runningCommands).toBe("");
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      expect(await versionInstalled()).toBe(before);

      app = await launch(program);
      await expectReady(app, version);
      await restartToUpdate(app);
      app = undefined;
    } finally {
      unpublish();
    }

    // La cierra, la instala y la abre, una sola vez.
    await expect.poll(versionInstalled, { timeout: 120_000 }).toContain(version);
    await expect.poll(visibleWindows, { timeout: 60_000 }).toBe(1);
    expect((await runningCommands()).split("\n")).toHaveLength(1);
    expect(await leftInWindows()).toEqual(everything);
    expect(readFileSync(join(dataFolder, "marca.txt"), "utf8")).toBe("datos");
    expectCarpetaRaizIntacta();

    // Ya no hay otra. La que abrió el instalador se cierra para poder preguntarle a una nuestra.
    await powershell("Stop-Process -Name rice-anime -Force -ErrorAction Ignore; exit 0");
    await expect.poll(runningCommands).toBe("");
    app = await launch(program);
    expect((await callApi(app, "getActualizaciones")).version).toBe(version);
    await app.close();
    app = undefined;
  });

  test("no se instala en una carpeta que ya tiene archivos", async () => {
    await expect(runRaw(installer(), ["/S", `/D=${carpetaRaiz}`])).rejects.toMatchObject({
      code: 2,
    });
    expect(existsSync(program)).toBe(true);
    expect(readdirSync(carpetaRaiz)).toEqual(["Faro de Sal"]);
    expectCarpetaRaizIntacta();
  });

  test("desinstalar en silencio, con la app abierta y bajando algo, conserva los datos", async () => {
    runCommand(`"${program}" --hidden`);
    await expect.poll(runningCommands).toContain("--hidden");
    const ffmpeg = spawn(
      join(folder, "resources", "tools", "ffmpeg.exe"),
      "-loglevel quiet -re -f lavfi -i testsrc -f null -".split(" "),
      { stdio: "ignore" },
    );
    const stopped = new Promise((resolve) => ffmpeg.once("exit", () => resolve(true)));
    expect(ffmpeg.exitCode).toBeNull();

    await startUninstall("QuietUninstallString");

    await expectUninstalled();
    await stopped;
    expect(await runningCommands()).toBe("");
    expect(existsSync(updaterCache)).toBe(false);
    expect(readFileSync(join(dataFolder, "marca.txt"), "utf8")).toBe("datos");
    expectCarpetaRaizIntacta();
  });

  test("ninguna opción borra los datos sin preguntar", async () => {
    await install();
    const uninstaller = join(folder, "Uninstall rice-anime.exe");
    // Con `_?=` no se copia a otro sitio, y se puede esperar a que termine.
    const args = ["/S", "--delete-app-data", `_?=${folder}`];
    await expect(runRaw(uninstaller, args)).rejects.toMatchObject({ code: 2 });
    expect(existsSync(program)).toBe(true);
    expect(existsSync(join(dataFolder, "marca.txt"))).toBe(true);
  });

  test("a quien responde que no, le conserva los datos", async () => {
    await startUninstall("UninstallString");
    await answer("¿Seguro que quieres desinstalar", "ok");
    await answer("¿Borrar también los datos", "no");

    await expectUninstalled();
    expect(readFileSync(join(dataFolder, "marca.txt"), "utf8")).toBe("datos");
    expectCarpetaRaizIntacta();
  });

  test("si la carpeta de las actualizaciones es un enlace, no toca lo que hay allí", async () => {
    await install();
    const otra = `${updaterCache}-de-verdad`;
    write(join(otra, "pending", "marca.txt"), "ajena");
    rmSync(updaterCache, { recursive: true, force: true });
    symlinkSync(otra, updaterCache, "junction");

    await startUninstall("QuietUninstallString");

    await expectUninstalled();
    expect(readFileSync(join(otra, "pending", "marca.txt"), "utf8")).toBe("ajena");
    expect(lstatSync(updaterCache).isSymbolicLink()).toBe(true);
    rmSync(updaterCache);
  });

  test("no borra los datos si entre ellos hay un Episodio", async () => {
    await install();
    const episodio = join(dataFolder, "Videos", "01.mp4");
    write(episodio, "video");

    await startUninstall("UninstallString");
    await answer("¿Seguro que quieres desinstalar", "ok");
    await answer("¿Borrar también los datos", "yes");
    await answer("No se borraron todos los datos", "onlyOk");

    await expectUninstalled();
    expect(readFileSync(episodio, "utf8")).toBe("video");
    rmSync(episodio);
  });

  test("a quien responde que sí, le borra solo los datos de la app", async () => {
    await install();
    // Al lado, y a través de un enlace.
    const vecina = `${dataFolder}-videos`;
    write(join(vecina, "01.mp4"), "video");
    symlinkSync(carpetaRaiz, join(dataFolder, "enlace"), "junction");

    await startUninstall("UninstallString");
    await answer("¿Seguro que quieres desinstalar", "ok");
    await answer("¿Borrar también los datos", "yes");

    await expectUninstalled();
    await expect.poll(() => existsSync(dataFolder)).toBe(false);
    expect(readFileSync(join(vecina, "01.mp4"), "utf8")).toBe("video");
    expectCarpetaRaizIntacta();
  });
});
