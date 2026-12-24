import { app, nativeImage } from "electron";
import ico from "../../build/icon.ico?asset";
import png from "../../build/icon.png?asset";
import type { TrayIcon } from "./lifecycle.ts";

/** Los de la bandeja, por su nombre de archivo. */
const trayFiles = import.meta.glob<string>("../../build/bandeja/*", {
  query: "?asset",
  import: "default",
  eager: true,
});

/** El icono como PNG, para las notificaciones del sistema. */
export const appImage = png;

/** Icono de la ventana y la barra de tareas. El `.ico` trae un dibujo propio para cada tamaño. */
export const windowIcon = process.platform === "win32" ? ico : png;

/** En macOS el icono sale del paquete de la app; sin empaquetar, el Dock mostraría el de Electron. */
export function setDevDockIcon() {
  if (!app.isPackaged) app.dock?.setIcon(png);
}

const trayNames: Record<TrayIcon, string> = {
  normal: "normal",
  downloading: "descargando",
  verification: "verificacion",
};

/** El icono de la bandeja. En macOS es una plantilla: el sistema le pone el color de la barra. */
export function trayImage(icon: TrayIcon) {
  const file = (ending: string) => {
    const path = trayFiles[`../../build/bandeja/${trayNames[icon]}${ending}`];
    if (!path) throw new Error(`Falta el icono ${trayNames[icon]}${ending}`);
    return path;
  };
  if (process.platform === "win32") return nativeImage.createFromPath(file(".ico"));
  if (process.platform !== "darwin") return nativeImage.createFromPath(file(".png"));
  // Al compilar, los archivos cambian de nombre: Electron no los reconocería como plantilla ni a 2x.
  const image = nativeImage.createFromPath(file("-mac.png"));
  const double = nativeImage.createFromPath(file("-mac@2x.png")).toPNG();
  image.addRepresentation({ scaleFactor: 2, buffer: double });
  image.setTemplateImage(true);
  return image;
}
