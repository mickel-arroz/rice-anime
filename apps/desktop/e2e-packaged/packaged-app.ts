import { join, resolve } from "node:path";
import { _electron, type ElectronApplication, expect } from "@playwright/test";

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

interface LaunchOptions {
  args?: string[];
  env?: Record<string, string>;
}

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
    args,
    env: { ...(process.env as Record<string, string>), ...env },
    colorScheme: null,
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
