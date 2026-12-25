import { execFile, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { type ElectronApplication, expect, test } from "@playwright/test";
import { leerFirma } from "../scripts/firma/certificado-de-prueba.ts";
import { powershell } from "../scripts/powershell.ts";
import { packageVersion } from "../scripts/version.ts";
import { distDir, expectLogin, launch } from "./packaged-app.ts";

const run = promisify(execFile);

// Instala de verdad: cambia el registro, los accesos y el inicio con el sistema. Solo en una máquina
// de GitHub, que se tira al terminar.
const isDisposable = process.env.GITHUB_ACTIONS === "true" && process.platform === "win32";
test.skip(!isDisposable, "El instalador solo se prueba en un Windows de GitHub Actions");
test.describe.configure({ mode: "serial" });

const folder = join(process.env.LOCALAPPDATA ?? "", "Programs", "rice-anime");
const program = join(folder, "rice-anime.exe");
const dataFolder = join(process.env.APPDATA ?? "", "rice-anime");

const installer = () => {
  const name = `rice-anime-${packageVersion(process.env)}-win-x64.exe`;
  expect(readdirSync(distDir)).toContain(name);
  return join(distDir, name);
};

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

  await run(file, ["/S"]);

  expect(existsSync(program)).toBe(true);
  const installed = (hive: string) =>
    powershell(
      `@(Get-ItemProperty '${hive}:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like 'rice-anime*' }).Count`,
    );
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
  await app.evaluate(({ app }) => {
    Object.assign(globalThis, {
      openedWith: new Promise((resolve) =>
        app.once("second-instance", (_event, argv) => resolve(argv)),
      ),
    });
  });
  await powershell("Start-Process 'rice-anime://prueba?desde=windows'");
  const argv = await app.evaluate(
    () => (globalThis as unknown as { openedWith: Promise<string[]> }).openedWith,
  );
  expect(argv.some((arg) => arg.startsWith("rice-anime://prueba"))).toBe(true);
});

test("«Iniciar con el sistema» arranca la app instalada sin mostrar la ventana", async () => {
  if (!app) throw new Error("La app no está abierta");
  const window = await app.firstWindow();
  const change = await window.evaluate(() =>
    (
      globalThis as unknown as { riceAnime: { setAutostart(on: boolean): Promise<string> } }
    ).riceAnime.setAutostart(true),
  );
  expect(change).toBe("saved");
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
