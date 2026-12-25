import { join } from "node:path";
import { appProtocol } from "@rice-anime/shared";
import { escapeValue, quoteExec, writeDesktopEntry, xdgFolder } from "./desktop-entry.ts";

interface Program {
  execPath: string;
  env: NodeJS.ProcessEnv;
}

/** El archivo de la AppImage que se está ejecutando, o `null` si la app no es una. */
export function appImageFile({ execPath, env: { APPIMAGE, APPDIR } }: Program): string | null {
  // Las dos variables pueden venir de otra AppImage, como la terminal desde la que se abrió.
  return APPIMAGE && APPDIR && execPath.startsWith(`${APPDIR}/`) ? APPIMAGE : null;
}

/** Una AppImage corre desde una carpeta temporal: lo que se puede volver a abrir es su archivo. */
export const linuxProgram = (program: Program) => appImageFile(program) ?? program.execPath;

/**
 * Distinto del que instala el `.deb`: el del Usuario taparía al del sistema, aun con la AppImage ya
 * borrada.
 */
const desktopName = "rice-anime-appimage.desktop";

/** `xdg-open`, donde no hay GNOME ni KDE, no entiende las comillas: solo si hacen falta. */
const execArg = (path: string) => (/^[\w/.+-]+$/.test(path) ? path : quoteExec(path));

/**
 * Nadie instala una AppImage, así que nada le dice al escritorio que abra con ella los enlaces
 * `rice-anime://`. Lo dice este `.desktop`, que no sale en el menú. Se escribe cada vez que se abre,
 * por si cambió de sitio. Devuelve su nombre, o `null` si no es una AppImage o no se pudo.
 *
 * No pasa por FileGuard: junto con el inicio con el sistema, es lo único que la app escribe fuera de
 * la Carpeta raíz y de su carpeta de datos.
 */
export function installAppImageLinks({ home, ...program }: Program & { home: string }) {
  const file = appImageFile(program);
  if (!file) return null;
  const folder = join(xdgFolder(program.env.XDG_DATA_HOME, home, ".local/share"), "applications");
  try {
    writeDesktopEntry(folder, desktopName, {
      Exec: `${execArg(file)} %u`,
      TryExec: escapeValue(file),
      Terminal: "false",
      NoDisplay: "true",
      MimeType: `x-scheme-handler/${appProtocol};`,
    });
    return desktopName;
  } catch (error) {
    console.error("No se pudieron asociar los enlaces a la AppImage:", error);
    return null;
  }
}
