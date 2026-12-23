import { readFileSync } from "node:fs";
import { BrowserWindow, nativeTheme } from "electron";
import type { Theme } from "../shared/ipc.ts";
import { palette } from "../shared/palette.ts";
import { replaceFile } from "./replace-file.ts";

const isTheme = (value: unknown): value is Theme => value === "light" || value === "dark";

/** El fondo del tema: es lo que se ve antes de que cargue la página. */
export const windowBackground = () =>
  palette.background[nativeTheme.shouldUseDarkColors ? "dark" : "light"];

/**
 * El tema de Electron decide el `prefers-color-scheme` de la ventana, así que aplicarlo antes de
 * crearla evita que abra con el tema equivocado. Sin elección guardada, sigue al del sistema.
 */
export function createThemeSetting(file: string) {
  nativeTheme.themeSource = readTheme(file) ?? "system";
  nativeTheme.on("updated", () => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.setBackgroundColor(windowBackground());
    }
  });

  return {
    async setTheme(theme: Theme): Promise<void> {
      // Llega por IPC: el tipo no garantiza el valor.
      if (!isTheme(theme)) throw new TypeError("Tema desconocido");
      nativeTheme.themeSource = theme;
      replaceFile(file, JSON.stringify({ theme }));
    },
  };
}

function readTheme(file: string): Theme | undefined {
  try {
    const { theme } = JSON.parse(readFileSync(file, "utf8"));
    return isTheme(theme) ? theme : undefined;
  } catch {
    // Primera vez, o archivo dañado: se empieza de nuevo con el tema del sistema.
    return undefined;
  }
}
