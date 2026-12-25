import { mkdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { replaceFile } from "./replace-file.ts";

/** Una carpeta personal de Linux: la de esa variable o, si no es una ruta absoluta, la de siempre. */
export const xdgFolder = (value: string | undefined, home: string, fallback: string) =>
  value && isAbsolute(value) ? value : join(home, fallback);

/** Guarda un `.desktop` de la app en esa carpeta, con esas claves en su grupo principal. */
export function writeDesktopEntry(folder: string, name: string, entry: Record<string, string>) {
  mkdirSync(folder, { recursive: true });
  const lines = Object.entries({ Type: "Application", Name: "rice-anime", ...entry }).map(
    ([key, value]) => `${key}=${value}`,
  );
  replaceFile(join(folder, name), `${["[Desktop Entry]", ...lines].join("\n")}\n`);
}

/** Un valor cualquiera de un `.desktop`, con sus barras escapadas. */
export const escapeValue = (value: string) =>
  value.replaceAll("\\", "\\\\").replaceAll("\n", "\\n");

/**
 * Un argumento de `Exec`, como pide la especificación de Desktop Entry: entre comillas, con `%` doble
 * y, después, escapado como cualquier otro valor del archivo.
 */
export const quoteExec = (arg: string) =>
  escapeValue(`"${arg.replace(/["`$\\]/g, "\\$&").replaceAll("%", "%%")}"`);

/** Las claves del grupo principal de un `.desktop`. */
export function parseDesktopEntry(content: string) {
  const [, main = ""] = content.split(/^\[Desktop Entry\]$/m);
  const [own = ""] = main.split(/^\[/m);
  return new Map(
    own.split("\n").map((line) => {
      const [key = "", ...value] = line.split("=");
      return [key.trim(), value.join("=").trim()];
    }),
  );
}
