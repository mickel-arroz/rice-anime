import { mkdir, readFile, rm } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { App } from "electron";
import { z } from "zod";
import type { AutostartChange } from "../shared/autostart.ts";
import { createJsonFile } from "./json-file.ts";
import { replaceFile } from "./replace-file.ts";

/** El argumento con el que el sistema arranca la app: sin mostrar la ventana. */
export const hiddenArg = "--hidden";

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
  /** Donde la app recuerda, en Windows, con qué ruta se anotó. */
  file: string;
  loginItems: LoginItems;
}

/** Dónde se anota en cada sistema que la app arranca sola. */
interface Entry {
  /** Si el sistema arranca la app, aunque sea con una ruta de antes. */
  isEnabled(): Promise<boolean>;
  enable(): Promise<void>;
  disable(): Promise<void>;
  /** Si está anotada con otra ruta, porque la app cambió de sitio, la corrige. No enciende nada. */
  repair(): Promise<void>;
  /** El sistema espera que el Usuario lo permita. */
  needsApproval(): boolean;
  /** El sistema arrancó esta instancia. */
  hasStartedApp(): boolean;
}

/**
 * "Iniciar con el sistema". Nunca recuerda el valor: se lo pregunta al sistema, porque el Usuario
 * también puede cambiarlo ahí.
 */
export function createAutostart(options: AutostartOptions) {
  const entry = entryFor(options);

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
      return entry.needsApproval() ? "needs-approval" : "failed";
    },

    /** Al abrir la app: si arranca con el sistema, que sea esta y no una ruta que ya no existe. */
    async repair() {
      try {
        await entry.repair();
      } catch (error) {
        console.error("No se pudo corregir el inicio con el sistema:", error);
      }
    },

    /** Si esta instancia la arrancó el sistema. En macOS solo se sabe con Electron ya listo. */
    isHiddenStart: entry.hasStartedApp,
  };
}

function entryFor(options: AutostartOptions): Entry {
  switch (options.platform) {
    case "darwin":
      return macEntry(options);
    case "win32":
      return windowsEntry(options);
    default:
      return linuxEntry(options);
  }
}

/** La copia sin empaquetar se anota aparte, para no pisar la instalada. */
const entryName = (isPackaged: boolean) => (isPackaged ? "rice-anime" : "rice-anime-dev");

const launchArgs = ({ isPackaged, appPath }: AutostartOptions) =>
  isPackaged ? [hiddenArg] : [appPath, hiddenArg];

function windowsEntry(options: AutostartOptions): Entry {
  const { execPath, isPackaged, loginItems, argv } = options;
  const name = entryName(isPackaged);
  // Electron solo enseña lo anotado con la ruta por la que se le pregunta.
  const paths = createJsonFile(options.file, z.record(z.string(), z.string()), {});

  /** Incluye lo que diga el Administrador de tareas. `openAtLogin` no lo mira, ni admite `name`. */
  const isEnabledAt = (path: string) =>
    loginItems
      .getLoginItemSettings({ path })
      .launchItems.some((item) => item.name === name && item.enabled);
  const isEnabledElsewhere = () => {
    const known = paths.get()[name];
    return known !== undefined && known !== execPath && isEnabledAt(known);
  };
  const remember = () => {
    if (paths.get()[name] !== execPath) paths.set({ ...paths.get(), [name]: execPath });
  };
  const enable = async () => {
    const args = launchArgs(options);
    loginItems.setLoginItemSettings({ openAtLogin: true, name, path: execPath, args });
    remember();
  };

  return {
    isEnabled: async () => isEnabledAt(execPath) || isEnabledElsewhere(),
    enable,
    async disable() {
      loginItems.setLoginItemSettings({ openAtLogin: false, name });
    },
    async repair() {
      if (isEnabledAt(execPath)) remember();
      else if (isEnabledElsewhere()) await enable();
    },
    needsApproval: () => false,
    hasStartedApp: () => hasHiddenArg(argv),
  };
}

function macEntry({ isPackaged, loginItems, argv }: AutostartOptions): Entry {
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
    // macOS anota la app, y no su ruta.
    async repair() {},
    needsApproval: () => loginItems.getLoginItemSettings().status === "requires-approval",
    // No admite argumentos, pero lo dice.
    hasStartedApp: () => hasHiddenArg(argv) || loginItems.getLoginItemSettings().wasOpenedAtLogin,
  };
}

/**
 * En Linux, un archivo en la carpeta de autoarranque del Usuario. Es lo único que la app escribe fuera
 * de la Carpeta raíz y de su carpeta de datos, y no pasa por FileGuard.
 */
function linuxEntry(options: AutostartOptions): Entry {
  const { env, home, isPackaged, argv } = options;
  const configHome = env.XDG_CONFIG_HOME;
  const config = configHome && isAbsolute(configHome) ? configHome : join(home, ".config");
  const folder = join(config, "autostart");
  const file = join(folder, `${entryName(isPackaged)}.desktop`);
  const exec = [linuxProgram(options), ...launchArgs(options)].map(quoteExec).join(" ");

  /** El comando que arranca el escritorio, o `null` si no arranca nada. */
  async function activeExec() {
    const entry = parseDesktopEntry(await readFile(file, "utf8").catch(() => ""));
    // Así lo desactivan los escritorios, sin borrarlo.
    const isOff =
      entry.get("Hidden") === "true" || entry.get("X-GNOME-Autostart-enabled") === "false";
    return isOff ? null : (entry.get("Exec") ?? null);
  }
  async function enable() {
    await mkdir(folder, { recursive: true });
    const lines = [
      "[Desktop Entry]",
      "Type=Application",
      "Name=rice-anime",
      `Exec=${exec}`,
      "Terminal=false",
    ];
    replaceFile(file, `${lines.join("\n")}\n`);
  }

  return {
    isEnabled: async () => (await activeExec()) !== null,
    enable,
    disable: () => rm(file, { force: true }),
    async repair() {
      const active = await activeExec();
      if (active !== null && active !== exec) await enable();
    },
    needsApproval: () => false,
    hasStartedApp: () => hasHiddenArg(argv),
  };
}

/** Una AppImage corre desde una carpeta temporal: lo que se puede volver a abrir es su archivo. */
export function linuxProgram({
  execPath,
  env: { APPIMAGE, APPDIR },
}: Pick<AutostartOptions, "execPath" | "env">) {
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
