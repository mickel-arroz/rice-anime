import { app } from "electron";
import ico from "../../build/icon.ico?asset";
import png from "../../build/icon.png?asset";

/** El icono como PNG, para las notificaciones del sistema. */
export const appImage = png;

/** Icono de la ventana y la barra de tareas. El `.ico` trae un dibujo propio para cada tamaño. */
export const windowIcon = process.platform === "win32" ? ico : png;

/** En macOS el icono sale del paquete de la app; sin empaquetar, el Dock mostraría el de Electron. */
export function setDevDockIcon() {
  if (!app.isPackaged) app.dock?.setIcon(png);
}
