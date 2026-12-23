import { ipcMain } from "electron";
import { type DesktopApi, ipcChannels } from "../shared/ipc.ts";

export function registerIpcHandlers(handlers: DesktopApi) {
  for (const name of Object.keys(ipcChannels) as (keyof DesktopApi)[]) {
    ipcMain.handle(ipcChannels[name], () => handlers[name]());
  }
}
