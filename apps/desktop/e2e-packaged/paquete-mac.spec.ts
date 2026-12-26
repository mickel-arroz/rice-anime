import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { type ElectronApplication, expect, test } from "@playwright/test";
import { installers } from "../scripts/publicacion/archivos.ts";
import { packageVersion } from "../scripts/version.ts";
import { binaries } from "./binarios.ts";
import { distDir, expectLink, expectLogin, launch } from "./packaged-app.ts";

const run = promisify(execFile);

// Instala de verdad, y cambia qué programa abre los enlaces. Solo en una máquina de GitHub, que se
// tira al terminar.
const isDisposable = process.env.GITHUB_ACTIONS === "true" && process.platform === "darwin";
test.skip(!isDisposable, "El DMG solo se prueba en un macOS de GitHub Actions");
test.describe.configure({ mode: "serial" });

const installed = "/Applications/rice-anime.app";
const tools = join(installed, "Contents/Resources/tools");

let app: ElectronApplication | undefined;
test.afterAll(() => app?.close());

test("el DMG trae la app y el acceso a Aplicaciones, donde se copia", async () => {
  const { mac } = installers(packageVersion(process.env));
  const volume = mkdtempSync(join(tmpdir(), "rice-anime-dmg-"));
  await run("hdiutil", [
    "attach",
    join(distDir, mac),
    ...["-nobrowse", "-readonly", "-mountpoint", volume],
  ]);
  try {
    expect(readlinkSync(join(volume, "Applications"))).toBe("/Applications");
    await run("ditto", [join(volume, "rice-anime.app"), installed]);
  } finally {
    await run("hdiutil", ["detach", volume, "-force"]);
  }
});

test("la firma ad-hoc es válida en las dos arquitecturas", async () => {
  const verify = (path: string, ...options: string[]) =>
    run("codesign", ["--verify", "--strict", "--all-architectures", ...options, path]);
  await verify(installed, "--deep");
  const { stderr } = await run("codesign", ["--display", "--verbose=2", installed]);
  expect(stderr).toContain("Signature=adhoc");
  expect(stderr).toContain("Identifier=io.github.mickel-arroz.rice-anime");

  // `--deep` no mira dentro de los recursos. El framework de Python no es un paquete normal, y
  // `codesign` lo juzgaría entero: su biblioteca se comprueba al ejecutar yt-dlp.
  const files = binaries(tools).filter((file) => !file.includes(".framework/"));
  expect(files.length).toBeGreaterThan(2);
  for (const file of files) await verify(join(tools, file));
});

// En Apple Silicon, la mitad de Intel corre con Rosetta.
for (const arch of process.arch === "arm64" ? ["arm64", "x86_64"] : ["x86_64"]) {
  for (const [path, flag, answer] of [
    ["ffmpeg", "-version", /^ffmpeg version /],
    ["ffprobe", "-version", /^ffprobe version /],
    ["yt-dlp/yt-dlp", "--version", /^\d{4}\.\d{2}\.\d{2}/],
  ] as const) {
    test(`${path} funciona en ${arch}`, async () => {
      const { stdout } = await run("arch", [`-${arch}`, join(tools, path), flag]);
      expect(stdout).toMatch(answer);
    });
  }
}

test("Info.plist declara los enlaces rice-anime://", async () => {
  const { stdout } = await run("plutil", [
    ...["-convert", "json", "-o", "-"],
    join(installed, "Contents/Info.plist"),
  ]);
  const info = JSON.parse(stdout);
  expect(info.CFBundleURLTypes).toMatchObject([{ CFBundleURLSchemes: ["rice-anime"] }]);
  expect(info.CFBundleIdentifier).toBe("io.github.mickel-arroz.rice-anime");
});

test("el comando de docs/instalar.md le quita la cuarentena de lo descargado", async () => {
  const quarantine = "com.apple.quarantine";
  await run("xattr", ["-w", quarantine, "0081;00000000;Safari;", installed]);

  await run("xattr", ["-dr", quarantine, installed]);

  expect((await run("xattr", [installed])).stdout).not.toContain(quarantine);
});

test("la app instalada abre en el login, con sus datos en su propia carpeta", async () => {
  app = await launch(join(installed, "Contents/MacOS/rice-anime"));
  await expectLogin(app);
  const dataFolder = join(homedir(), "Library/Application Support/rice-anime");
  expect(await app.evaluate(({ app }) => app.getPath("userData"))).toBe(dataFolder);
  expect(existsSync(dataFolder)).toBe(true);
});

test("un enlace rice-anime:// que abre macOS le llega a la app", async () => {
  if (!app) throw new Error("La app no está abierta");
  await expectLink(app, (link) => run("open", [link]));
});
