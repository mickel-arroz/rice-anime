import { ipcMain } from "electron";
import { type DesktopRequests, ipcChannels } from "../shared/ipc.ts";

export function registerIpcHandlers(handlers: DesktopRequests) {
  for (const name of Object.keys(ipcChannels) as (keyof DesktopRequests)[]) {
    const handler = handlers[name] as (...args: unknown[]) => Promise<unknown>;
    ipcMain.handle(ipcChannels[name], (_event, ...args) => handler(...args));
  }
}
