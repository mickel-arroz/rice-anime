import { join, resolve } from "node:path";
import { _electron, type ElectronApplication, expect } from "@playwright/test";
import type { DesktopRequests } from "../src/shared/ipc.ts";

export const distDir = resolve(import.meta.dirname, "../dist");

const unpackedPrograms: Partial<Record<NodeJS.Platform, string>> = {
  win32: "win-unpacked/rice-anime.exe",
  darwin: "mac-universal/rice-anime.app/Contents/MacOS/rice-anime",
  linux: "linux-unpacked/rice-anime",
};

/** El ejecutable que deja electron-builder antes de hacer el instalador. */
export function unpackedProgram() {
  const program = unpackedPrograms[process.platform];
  if (!program) throw new Error(`No se empaqueta para ${process.platform}`);
  return join(distDir, program);
}

/** La carpeta con todo lo que se distribuye. En macOS, la app entera. */
export const packageDir = () =>
  process.platform === "darwin"
    ? resolve(unpackedProgram(), "../../..")
    : resolve(unpackedProgram(), "..");

interface LaunchOptions {
  args?: string[];
  env?: Record<string, string>;
}

/** La app instalada busca actualizaciones al abrirse: en las pruebas, solo llega a esta máquina. */
const offline = "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1";

/**
 * Abre una app empaquetada. No admite los dobles de `e2e`: ignora `-r` y casi todas las variables
 * de los tests.
 */
export async function launch(
  executablePath: string,
  { args = [], env = {} }: LaunchOptions = {},
): Promise<ElectronApplication> {
  const app = await _electron.launch({
    executablePath,
    args: [offline, ...args],
    env: { ...(process.env as Record<string, string>), ...env },
    colorScheme: null,
    // Si no, en Linux Playwright añade --no-sandbox, y no se probaría lo que abre el Usuario.
    chromiumSandbox: true,
    timeout: 60_000,
  });
  // Con alguien escuchando, Electron no abre un diálogo, que detendría la app.
  await app.evaluate(() => {
    process.on("uncaughtException", (error) => console.error(error));
  });
  return app;
}

export async function expectLogin(app: ElectronApplication) {
  const window = await app.firstWindow();
  await expect(window.getByRole("button", { name: "Iniciar sesión con Google" })).toBeVisible();
  return window;
}

/** Le pide algo al proceso principal, como lo hace la ventana. */
export async function callApi<Name extends keyof DesktopRequests>(
  app: ElectronApplication,
  name: Name,
  ...args: Parameters<DesktopRequests[Name]>
) {
  const window = await app.firstWindow();
  const answer = await window.evaluate(
    ({ name, args }) => {
      const { riceAnime } = globalThis as unknown as {
        riceAnime: Record<keyof DesktopRequests, (...args: unknown[]) => Promise<unknown>>;
      };
      return riceAnime[name](...args);
    },
    { name, args },
  );
  return answer as Awaited<ReturnType<DesktopRequests[Name]>>;
}

/**
 * Hace que el sistema abra un enlace `rice-anime://`, y espera a que le llegue a esa app, que ya está
 * abierta.
 */
export async function expectLink(
  app: ElectronApplication,
  open: (link: string) => Promise<unknown>,
) {
  await app.evaluate(({ app }) => {
    Object.assign(globalThis, {
      openedLink: new Promise((resolve) => {
        const received = (values: string[]) =>
          resolve(values.find((value) => value.startsWith("rice-anime://")));
        app.once("second-instance", (_event, argv) => received(argv));
        app.once("open-url", (_event, url) => received([url]));
      }),
    });
  });
  const link = "rice-anime://prueba?desde=sistema";
  await open(link);
  const received = await app.evaluate(
    () => (globalThis as unknown as { openedLink: Promise<string | undefined> }).openedLink,
  );
  // Al pasar por el sistema puede ganar una barra.
  expect(received?.replace("prueba/?", "prueba?")).toBe(link);
}
