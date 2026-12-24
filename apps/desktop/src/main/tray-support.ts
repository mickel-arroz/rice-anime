import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** Lo que se espera a que el escritorio responda. */
const timeoutMs = 2000;

const watcher = "org.kde.StatusNotifierWatcher";
const path = "/StatusNotifierWatcher";
const getProperty = "org.freedesktop.DBus.Properties.Get";
const property = "IsStatusNotifierHostRegistered";

/** Los programas con los que se le puede preguntar. Casi todos los escritorios traen el primero. */
const questions: [program: string, args: string[]][] = [
  [
    "gdbus",
    [
      ...["call", "--session", "--dest", watcher, "--object-path", path],
      ...["--method", getProperty, watcher, property],
    ],
  ],
  [
    "dbus-send",
    [
      ...["--session", "--print-reply", `--dest=${watcher}`, path],
      ...[getProperty, `string:${watcher}`, `string:${property}`],
    ],
  ],
];

type Run = (program: string, args: string[]) => Promise<string>;

const run: Run = async (program, args) =>
  (await promisify(execFile)(program, args, { timeout: timeoutMs })).stdout;

/**
 * Si el escritorio muestra iconos de bandeja. En Linux depende de cuál sea: GNOME no los muestra sin
 * una extensión, y Electron no avisa. Se le pregunta lo mismo que Chromium antes de poner el suyo. En
 * la duda no los hay: minimizada, la ventana sigue a mano; oculta y sin icono, se perdería.
 */
export const createTraySupport = (platform: NodeJS.Platform, ask = run) =>
  async function isSupported(): Promise<boolean> {
    if (platform !== "linux") return true;
    for (const [program, args] of questions) {
      try {
        return /\btrue\b/.test(await ask(program, args));
      } catch (error) {
        const isMissing = (error as NodeJS.ErrnoException).code === "ENOENT";
        if (!isMissing) return false;
      }
    }
    return false;
  };
