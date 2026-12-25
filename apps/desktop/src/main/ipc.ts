import { ipcMain, type WebContents } from "electron";
import type { DesktopRequests } from "../shared/ipc.ts";

/**
 * Atiende cada función de la ventana en un canal con su mismo nombre. Solo responde a la ventana de
 * la app: las de un Sitio muestran una web ajena.
 */
export function registerIpcHandlers(
  handlers: DesktopRequests,
  isAppWindow: (sender: WebContents) => boolean,
) {
  for (const [name, handler] of Object.entries(handlers)) {
    ipcMain.handle(name, (event, ...args) => {
      if (!isAppWindow(event.sender)) throw new Error("Petición de otra ventana");
      return handler(...args);
    });
  }
}
