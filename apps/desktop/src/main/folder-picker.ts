import { type BrowserWindow, dialog } from "electron";

/** Abre el selector de carpetas del sistema sobre la ventana. `null` si se cancela. */
export async function pickFolder(window: BrowserWindow | null, current: string | undefined) {
  const options: Electron.OpenDialogOptions = {
    title: "Elegir la Carpeta raíz",
    buttonLabel: "Elegir carpeta",
    properties: ["openDirectory", "createDirectory"],
    ...(current !== undefined && { defaultPath: current }),
  };
  const { canceled, filePaths } = await (window
    ? dialog.showOpenDialog(window, options)
    : dialog.showOpenDialog(options));
  return canceled ? null : (filePaths[0] ?? null);
}
