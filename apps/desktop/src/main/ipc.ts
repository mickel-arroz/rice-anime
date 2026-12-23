import { ipcMain } from "electron";
import { type DesktopApi, ipcChannels } from "../shared/ipc.ts";

export function registerIpcHandlers(handlers: DesktopApi) {
  for (const name of Object.keys(ipcChannels) as (keyof DesktopApi)[]) {
    const handler = handlers[name] as (...args: unknown[]) => Promise<unknown>;
    ipcMain.handle(ipcChannels[name], (_event, ...args) => handler(...args));
  }
}
