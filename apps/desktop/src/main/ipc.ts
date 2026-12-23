import { ipcMain } from "electron";
import type { DesktopRequests } from "../shared/ipc.ts";

/** Atiende cada función de la ventana en un canal con su mismo nombre. */
export function registerIpcHandlers(handlers: DesktopRequests) {
  for (const [name, handler] of Object.entries(handlers)) {
    ipcMain.handle(name, (_event, ...args) => handler(...args));
  }
}
