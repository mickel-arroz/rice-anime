import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { App, SafeStorage } from "electron";

/** Con este argumento, la app solo crea la clave y sale. */
const onlyKeyArg = "--solo-crear-clave";
/** De sobra: tarda unas décimas. Si se agota, la app abre igual. */
const createTimeoutMs = 10_000;

/** Si este proceso es el que abre `ensureCipherKey`. */
export const onlyCreatesKey = (argv: string[]) => argv.includes(onlyKeyArg);

/** Crea la clave y sale. Al salir por las buenas, Chromium la escribe. */
export async function createKeyAndQuit(app: App, cipher: Pick<SafeStorage, "encryptStringAsync">) {
  await app.whenReady();
  // Espera a que el cifrado esté listo: si sale antes, la clave no llega a escribirse.
  await cipher.encryptStringAsync("muestra").catch(() => {});
  app.quit();
}

function hasKey(userData: string) {
  try {
    const state = JSON.parse(readFileSync(join(userData, "Local State"), "utf8"));
    return Boolean(state.os_crypt?.encrypted_key);
  } catch {
    return false;
  }
}

/**
 * En Windows, la clave con la que se cifra la sesión la crea Chromium la primera vez que abre la app,
 * pero no la escribe hasta 10 segundos después. Si la app se cierra de golpe antes, lo cifrado ya no se
 * puede leer. No hay forma de pedirle que la escriba ya, salvo salir: por eso, si no está, otro proceso
 * la crea y sale. Hay que llamarla antes de que la app esté lista, que es cuando Chromium la lee.
 */
export function ensureCipherKey(
  { userData, args }: { userData: string; args: string[] },
  { platform, execPath } = process,
) {
  if (platform !== "win32" || hasKey(userData)) return;
  const { error } = spawnSync(execPath, [...args, `--user-data-dir=${userData}`, onlyKeyArg], {
    timeout: createTimeoutMs,
    windowsHide: true,
    stdio: "ignore",
  });
  if (error || !hasKey(userData)) {
    console.error("No se pudo guardar ya la clave de cifrado:", error ?? "no quedó escrita");
  }
}
