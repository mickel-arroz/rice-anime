import { readFileSync } from "node:fs";
import type { CarpetaChoice, CarpetaRaiz, DownloadsChange } from "../shared/ajustes.ts";
import type { FileGuard } from "./file-guard.ts";
import { replaceFile } from "./replace-file.ts";

interface AjustesOptions {
  /** Donde se recuerda la Carpeta raíz. */
  file: string;
  guard: Pick<FileGuard, "checkRoot">;
  /** Abre el selector de carpetas del sistema, en la actual si la hay. `null` si se cancela. */
  pickFolder(current: string | undefined): Promise<string | null>;
  /** Guarda en la API si esta PC descarga. Devuelve si se pudo. */
  saveDownloads(enabled: boolean): Promise<boolean>;
  onChange(carpeta: CarpetaRaiz | null): void;
}

/** Los ajustes de esta computadora: su Carpeta raíz, y si descarga. */
export function createAjustes(options: AjustesOptions) {
  const { file, guard, pickFolder, saveDownloads, onChange } = options;
  let path = readPath(file);
  let shown: CarpetaRaiz | null = null;

  const show = (next: CarpetaRaiz | null) => {
    if (JSON.stringify(next) !== JSON.stringify(shown)) onChange(next);
    shown = next;
    return next;
  };

  /** La Carpeta raíz, comprobada en el disco: pudo desconectarse o cambiar de permisos. */
  async function getCarpetaRaiz(): Promise<CarpetaRaiz | null> {
    const checked = path;
    if (checked === null) return show(null);
    const check = await guard.checkRoot(checked);
    // Se eligió otra durante la espera.
    if (path !== checked) return getCarpetaRaiz();
    return show(
      check.ok
        ? { path: checked, problem: null, freeBytes: check.freeBytes }
        : { path: checked, problem: check.problem, freeBytes: null },
    );
  }

  return {
    getCarpetaRaiz,

    /** Deja elegir otra con el selector del sistema. Si no sirve, sigue la que había. */
    async chooseCarpetaRaiz(): Promise<CarpetaChoice> {
      const picked = await pickFolder(path ?? undefined);
      if (picked === null) return { status: "cancelled" };
      const check = await guard.checkRoot(picked);
      if (!check.ok) return { status: "rejected", path: picked, problem: check.problem };

      const previous = path === check.path ? null : path;
      replaceFile(file, JSON.stringify({ path: check.path }));
      path = check.path;
      show({ path, problem: null, freeBytes: check.freeBytes });
      return { status: "chosen", previous };
    },

    async setDownloads(enabled: boolean): Promise<DownloadsChange> {
      if (enabled) {
        const carpeta = await getCarpetaRaiz();
        if (!carpeta || carpeta.problem) return "no-folder";
      }
      return (await saveDownloads(enabled)) ? "saved" : "failed";
    },
  };
}

function readPath(file: string): string | null {
  try {
    const { path } = JSON.parse(readFileSync(file, "utf8"));
    return typeof path === "string" ? path : null;
  } catch {
    // Primera vez, o archivo dañado: toca elegirla.
    return null;
  }
}
