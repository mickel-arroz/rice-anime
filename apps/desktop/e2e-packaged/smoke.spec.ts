import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { type ElectronApplication, expect, test } from "@playwright/test";
import { packageVersion } from "../scripts/version.ts";
import { architectures, binaries } from "./binarios.ts";
import { expectLogin, launch, packageDir, unpackedProgram } from "./packaged-app.ts";

const run = promisify(execFile);
const exe = process.platform === "win32" ? ".exe" : "";

let app: ElectronApplication;
let resources: string;

test.beforeAll(async ({ browserName: _ }, testInfo) => {
  app = await launch(unpackedProgram(), {
    args: [
      `--user-data-dir=${testInfo.outputPath("user-data")}`,
      // En la PC de quien corre los tests, la ventana no se muestra.
      ...(process.env.CI ? [] : ["--hidden"]),
    ],
    // Solo la app instalada debe quedar asociada a los enlaces del sistema.
    env: { RICE_ANIME_SKIP_PROTOCOL: "1" },
  });
  resources = await app.evaluate(() => process.resourcesPath);
});
test.afterAll(() => app?.close());

test("la app empaquetada abre en el login", async () => {
  await expectLogin(app);
  expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true);
});

test("lo que cifra nada más estrenarla se puede leer aunque se cierre de golpe", async ({
  browserName: _,
}, testInfo) => {
  test.skip(process.platform !== "win32", "En los demás sistemas, la clave no la guarda Chromium");
  const options = {
    args: [
      `--user-data-dir=${testInfo.outputPath("recien-estrenada")}`,
      ...(process.env.CI ? [] : ["--hidden"]),
    ],
    env: { RICE_ANIME_SKIP_PROTOCOL: "1" },
  };
  const first = await launch(unpackedProgram(), options);
  const encrypted = await first.evaluate(async ({ safeStorage }) =>
    (await safeStorage.encryptStringAsync("la sesión")).toString("base64"),
  );
  const closed = first.waitForEvent("close");
  // No llega a responder.
  first.evaluate(() => process.kill(process.pid, "SIGKILL")).catch(() => {});
  await closed;

  const second = await launch(unpackedProgram(), options);
  const { result } = await second.evaluate(
    ({ safeStorage }, encrypted) =>
      safeStorage.decryptStringAsync(Buffer.from(encrypted, "base64")),
    encrypted,
  );
  await second.close();
  expect(result).toBe("la sesión");
});

test("lleva el nombre y la versión que se pidieron al empaquetar", async () => {
  const about = await app.evaluate(({ app }) => ({ name: app.name, version: app.getVersion() }));
  expect(about).toEqual({ name: "rice-anime", version: packageVersion(process.env) });
});

for (const [name, path, flag, answer] of [
  ["ffmpeg", `ffmpeg${exe}`, "-version", /^ffmpeg version /],
  ["ffprobe", `ffprobe${exe}`, "-version", /^ffprobe version /],
  ["yt-dlp", `yt-dlp/yt-dlp${exe}`, "--version", /^\d{4}\.\d{2}\.\d{2}/],
] as const) {
  test(`${name} responde desde los recursos de la app`, async () => {
    const { stdout } = await run(join(resources, "tools", path), [flag], { windowsHide: true });
    expect(stdout).toMatch(answer);
  });
}

test("ffmpeg se compiló con la licencia que dicen los avisos", async () => {
  const { stdout } = await run(join(resources, "tools", `ffmpeg${exe}`), ["-hide_banner", "-L"], {
    windowsHide: true,
  });
  const notices = readFileSync(join(resources, "licencias/AVISOS.txt"), "utf8");
  const license = process.platform === "darwin" ? "GPL" : "LGPL";
  expect(notices).toContain(`Licencia: GNU ${license}, versión 3 o posterior`);
  const text = stdout.replace(/\s+/g, " ");
  expect(text).toContain(
    `GNU ${license === "LGPL" ? "Lesser General" : "General"} Public License as published by the Free Software Foundation; either version 3`,
  );
});

test("todos los ejecutables y bibliotecas son para la arquitectura del paquete", () => {
  const expected = process.platform === "darwin" ? ["arm64", "x64"] : ["x64"];
  const found = binaries(packageDir());
  // Al menos la app, ffmpeg, ffprobe y yt-dlp con sus bibliotecas.
  expect(found.length).toBeGreaterThan(10);
  const wrong = found
    .map((file) => `${file}: ${architectures(join(packageDir(), file))}`)
    .filter((line) => !line.endsWith(`: ${expected}`));
  expect(wrong).toEqual([]);
});

test("trae las licencias de lo que redistribuye", () => {
  const licencias = join(resources, "licencias");
  const notices = readFileSync(join(licencias, "AVISOS.txt"), "utf8");
  expect(notices).toContain("ffmpeg y ffprobe");
  expect(notices).toContain("yt-dlp");
  // Cada archivo que nombran los avisos está al lado.
  const named = [...new Set(notices.match(/[\w.-]+\.txt/g))].filter(
    (name) => name !== "THIRD_PARTY_LICENSES.txt",
  );
  expect(named.length).toBeGreaterThan(2);
  expect(named.filter((name) => !existsSync(join(licencias, name)))).toEqual([]);
  expect(existsSync(join(resources, "tools/yt-dlp/_internal/THIRD_PARTY_LICENSES.txt"))).toBe(true);
  // En macOS, junto al programa quedarían fuera de la app.
  const folder = process.platform === "darwin" ? resources : dirname(unpackedProgram());
  for (const name of ["LICENSE.electron.txt", "LICENSES.chromium.html"]) {
    expect(existsSync(join(folder, name)), name).toBe(true);
  }
});

test("solo conoce la API que se fijó al compilar, y ningún secreto", () => {
  // El paquete no va comprimido: se puede leer tal cual.
  const code = readFileSync(join(resources, "app.asar"), "latin1");
  const apiUrl = process.env.MAIN_VITE_API_URL;
  if (process.env.CI) expect(apiUrl, "falta MAIN_VITE_API_URL").toBeTruthy();
  if (apiUrl) expect(code).toContain(apiUrl);
  for (const text of [
    "http://localhost:8787",
    // Entre comillas: así empieza el nombre de un archivo en el índice del paquete.
    '".env',
    "BETTER_AUTH_SECRET",
    "GOOGLE_CLIENT_SECRET",
    "TURSO_AUTH_TOKEN",
  ]) {
    expect(code.includes(text), text).toBe(false);
  }
});
