import { mkdir, readFile, rm } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { App } from "electron";
import type { AutostartChange } from "../shared/autostart.ts";
import { replaceFile } from "./replace-file.ts";

/** El argumento con el que el sistema arranca la app: sin mostrar la ventana. */
const hiddenArg = "--hidden";

/** Si alguien abrió la app con esos argumentos, o la arrancó el sistema. */
export const hasHiddenArg = (argv: string[]) => argv.includes(hiddenArg);

/** El ajuste de inicio que ofrece Electron en Windows y macOS. */
export type LoginItems = Pick<App, "getLoginItemSettings" | "setLoginItemSettings">;

interface AutostartOptions {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  /** El ejecutable. Sin empaquetar es el de Electron, que necesita la carpeta de la app. */
  execPath: string;
  appPath: string;
  /** Argumentos con los que arrancó esta instancia. */
  argv: string[];
  env: NodeJS.ProcessEnv;
  /** La carpeta personal del Usuario. */
  home: string;
  loginItems: LoginItems;
}

/** Dónde se anota en cada sistema que la app arranca sola. */
interface Entry {
  isEnabled(): Promise<boolean>;
  enable(): Promise<void>;
  disable(): Promise<void>;
}

/**
 * "Iniciar con el sistema". Nunca recuerda el valor: se lo pregunta al sistema, porque el Usuario
 * también puede cambiarlo ahí.
 */
export function createAutostart(options: AutostartOptions) {
  const { platform, argv, loginItems } = options;
  const isMac = platform === "darwin";
  const entry = isMac
    ? macEntry(options)
    : platform === "win32"
      ? windowsEntry(options)
      : linuxEntry(options);

  return {
    isEnabled: entry.isEnabled,

    async setEnabled(enabled: boolean): Promise<AutostartChange> {
      try {
        await (enabled ? entry.enable() : entry.disable());
      } catch (error) {
        console.error("No se pudo cambiar el inicio con el sistema:", error);
        return "failed";
      }
      // Electron no dice si el sistema hizo el cambio.
      if ((await entry.isEnabled()) === enabled) return "saved";
      const needsApproval =
        isMac && loginItems.getLoginItemSettings().status === "requires-approval";
      return needsApproval ? "needs-approval" : "failed";
    },

    /**
     * Si esta instancia la arrancó el sistema. macOS no admite argumentos, pero lo dice; solo lo sabe
     * con Electron ya listo.
     */
    isHiddenStart: () =>
      hasHiddenArg(argv) || (isMac && loginItems.getLoginItemSettings().wasOpenedAtLogin),
  };
}

/** La copia sin empaquetar se anota aparte, para no pisar la instalada. */
const entryName = (isPackaged: boolean) => (isPackaged ? "rice-anime" : "rice-anime-dev");

const launchArgs = ({ isPackaged, appPath }: AutostartOptions) =>
  isPackaged ? [hiddenArg] : [appPath, hiddenArg];

function windowsEntry(options: AutostartOptions): Entry {
  const { execPath, isPackaged, loginItems } = options;
  const name = entryName(isPackaged);
  return {
    // Incluye lo que diga el Administrador de tareas. `openAtLogin` no lo mira, ni admite `name`.
    async isEnabled() {
      const { launchItems } = loginItems.getLoginItemSettings({ path: execPath });
      return launchItems.some((item) => item.name === name && item.enabled);
    },
    async enable() {
      const args = launchArgs(options);
      loginItems.setLoginItemSettings({ openAtLogin: true, name, path: execPath, args });
    },
    async disable() {
      loginItems.setLoginItemSettings({ openAtLogin: false, name });
    },
  };
}

function macEntry({ isPackaged, loginItems }: AutostartOptions): Entry {
  return {
    isEnabled: async () => loginItems.getLoginItemSettings().openAtLogin,
    async enable() {
      // Se registra el paquete entero, que sin instalar es el de Electron, y no la app.
      if (!isPackaged) throw new Error("En macOS solo arranca sola una app instalada");
      loginItems.setLoginItemSettings({ openAtLogin: true });
    },
    async disable() {
      if (isPackaged) loginItems.setLoginItemSettings({ openAtLogin: false });
    },
  };
}

/**
 * En Linux, un archivo en la carpeta de autoarranque del Usuario. Es lo único que la app escribe fuera
 * de la Carpeta raíz y de su carpeta de datos, y no pasa por FileGuard.
 */
function linuxEntry(options: AutostartOptions): Entry {
  const { env, home, isPackaged } = options;
  const configHome = env.XDG_CONFIG_HOME;
  const config = configHome && isAbsolute(configHome) ? configHome : join(home, ".config");
  const folder = join(config, "autostart");
  const file = join(folder, `${entryName(isPackaged)}.desktop`);
  const exec = [linuxProgram(options), ...launchArgs(options)].map(quoteExec).join(" ");

  return {
    async isEnabled() {
      const entry = parseDesktopEntry(await readFile(file, "utf8").catch(() => ""));
      return (
        entry.get("Exec") === exec &&
        // Así lo desactivan los escritorios, sin borrarlo.
        entry.get("Hidden") !== "true" &&
        entry.get("X-GNOME-Autostart-enabled") !== "false"
      );
    },
    async enable() {
      await mkdir(folder, { recursive: true });
      const lines = [
        "[Desktop Entry]",
        "Type=Application",
        "Name=rice-anime",
        `Exec=${exec}`,
        "Terminal=false",
      ];
      replaceFile(file, `${lines.join("\n")}\n`);
    },
    disable: () => rm(file, { force: true }),
  };
}

/** Una AppImage corre desde una carpeta temporal: lo que se puede volver a abrir es su archivo. */
function linuxProgram({ execPath, env: { APPIMAGE, APPDIR } }: AutostartOptions) {
  // Las dos variables pueden venir de otra AppImage, como la terminal desde la que se abrió.
  const isOwn = APPIMAGE && APPDIR && execPath.startsWith(`${APPDIR}/`);
  return isOwn ? APPIMAGE : execPath;
}

/**
 * Un argumento de `Exec`, como pide la especificación de Desktop Entry: entre comillas, con `%` doble
 * y, después, con las barras escapadas otra vez, como en cualquier otro valor del archivo.
 */
const quoteExec = (arg: string) =>
  `"${arg.replace(/["`$\\]/g, "\\$&").replaceAll("%", "%%")}"`
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n");

/** Las claves del grupo principal de un `.desktop`. */
function parseDesktopEntry(content: string) {
  const [, main = ""] = content.split(/^\[Desktop Entry\]$/m);
  const [own = ""] = main.split(/^\[/m);
  return new Map(
    own.split("\n").map((line) => {
      const [key = "", ...value] = line.split("=");
      return [key.trim(), value.join("=").trim()];
    }),
  );
}
