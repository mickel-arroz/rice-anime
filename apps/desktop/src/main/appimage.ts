import { spawn } from "node:child_process";
import { accessSync, constants, statfsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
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

/** Si se puede poner otro archivo en lugar del suyo: es la carpeta la que tiene que admitirlo. */
export function canWriteBeside(file: string): boolean {
  try {
    accessSync(dirname(file), constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Si la versión nueva puede ocupar el sitio de la que hay. Se comprueba antes porque electron-updater
 * borra la vieja primero: si después no cupiera, no quedaría ninguna.
 */
export function canReplaceAppImage(file: string, downloaded: string): boolean {
  try {
    const folder = dirname(file);
    const { dev, size } = statSync(downloaded);
    // En el mismo disco solo cambia de sitio.
    if (statSync(folder).dev !== dev) {
      const { bavail, bsize } = statfsSync(folder);
      if (bavail * bsize < size) return false;
    }
    return canWriteBeside(file);
  } catch {
    return false;
  }
}

/**
 * Espera a que termine el proceso `$0`, aunque nadie lo recoja, y abre lo demás. Una AppImage sigue
 * montada, y ocupando su sitio en el disco, mientras quede abierto un descriptor que heredan sus
 * procesos: es de los primeros, y `sh` solo sabe cerrar los de una cifra.
 */
const openAfterExit = `
  exec 3>&- 4>&- 5>&- 6>&- 7>&- 8>&- 9>&-
  while kill -0 "$0" && ! grep -q "^State:.Z" "/proc/$0/status"; do sleep 0.1; done
  exec "$@"
`;

/**
 * Vuelve a abrir una AppImage cuando esta app termine de salir: antes, se cerraría por ser la segunda.
 *
 * `app.relaunch` no sirve. Lo que abre queda sin permiso para ganar privilegios (`no_new_privs`), y una
 * AppImage necesita `fusermount`, que es setuid, para montarse: no llegaría a abrirse.
 */
export function reopenAppImage(file: string, args: string[]) {
  spawn("/bin/sh", ["-c", openAfterExit, String(process.pid), file, ...args], {
    detached: true,
    stdio: "ignore",
  })
    .on("error", (error) => console.error("No se pudo volver a abrir la AppImage:", error))
    .unref();
}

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
 * No pasa por FileGuard. Es una de las excepciones a escribir solo en la Carpeta raíz y en la carpeta de
 * datos: están todas en "Dónde escribe la app", en `docs/como-funciona.md`.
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
