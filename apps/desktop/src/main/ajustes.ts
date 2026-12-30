import { z } from "zod";
import type { CarpetaChoice, CarpetaRaiz, DownloadsChange } from "../shared/ajustes.ts";
import type { OpenedRoot } from "./descargas/descargar.ts";
import type { FileGuard } from "./file-guard.ts";
import { createJsonFile } from "./json-file.ts";

const ajustesSchema = z.object({ path: z.string().nullable() });

export type Ajustes = ReturnType<typeof createAjustes>;

interface AjustesOptions {
  /** Donde se recuerda la Carpeta raíz. */
  file: string;
  guard: Pick<FileGuard, "checkRoot" | "openRoot">;
  /** Abre el selector de carpetas del sistema, en la actual si la hay. `null` si se cancela. */
  pickFolder(current: string | undefined): Promise<string | null>;
  /** Guarda en la API si esta PC descarga. Devuelve si se pudo. */
  saveDownloads(enabled: boolean): Promise<boolean>;
  /** Cambió algo de ella, aunque solo sea su espacio libre. */
  onChange(carpeta: CarpetaRaiz | null): void;
  /** Se puede usar, y es otra o antes tenía un problema. */
  onAvailable(): void;
  /** El Usuario eligió una que sirve, aunque sea la misma. */
  onChosen(): void;
}

/** Los ajustes de esta computadora: su Carpeta raíz, y si descarga. */
export function createAjustes(options: AjustesOptions) {
  const { file, guard, pickFolder, saveDownloads, onChange, onAvailable, onChosen } = options;
  const saved = createJsonFile(file, ajustesSchema, { path: null });
  let { path } = saved.get();
  let shown: CarpetaRaiz | null = null;
  /** Las veces que se leyó el disco: el número de cada lectura. */
  let readings = 0;
  /** El de la que se muestra. */
  let shownReading = 0;

  const show = (next: CarpetaRaiz | null, reading: number) => {
    const previous = shown;
    const isOther = next?.path !== previous?.path;
    // Empezó antes que la que se muestra, y llegó después.
    if (!isOther && reading < shownReading) return previous;
    shown = next;
    shownReading = reading;
    if (JSON.stringify(next) !== JSON.stringify(previous)) onChange(next);
    if (next && !next.problem && (isOther || previous?.problem)) onAvailable();
    return next;
  };

  /** La comprueba en el disco, una sola vez: pudo desconectarse o cambiar de permisos. */
  async function look(): Promise<{ carpeta: CarpetaRaiz | null; opened: OpenedRoot }> {
    const checked = path;
    if (checked === null) {
      const opened = { ok: false, path: null, problem: "missing" } as const;
      return { carpeta: show(null, ++readings), opened };
    }
    const reading = ++readings;
    const opened = await guard.openRoot(checked);
    // Se eligió otra durante la espera.
    if (path !== checked) return look();
    const next = opened.ok
      ? { path: checked, problem: null, freeBytes: opened.root.freeBytes }
      : { path: checked, problem: opened.problem, freeBytes: null };
    return {
      carpeta: show(next, reading),
      opened: opened.ok ? opened : { ...opened, path: checked },
    };
  }

  return {
    /** Cuál es, sin mirar el disco. */
    getPath: () => path,

    /** La Carpeta raíz, recién comprobada. */
    getCarpetaRaiz: async () => (await look()).carpeta,

    /** La abre para leer y escribir en ella, recién comprobada. */
    openCarpetaRaiz: async () => (await look()).opened,

    /** Deja elegir otra con el selector del sistema. Si no sirve, sigue la que había. */
    async chooseCarpetaRaiz(): Promise<CarpetaChoice> {
      const picked = await pickFolder(path ?? undefined);
      if (picked === null) return { status: "cancelled" };
      const reading = ++readings;
      const check = await guard.checkRoot(picked);
      if (!check.ok) return { status: "rejected", path: picked, problem: check.problem };

      const previous = path === check.path ? null : path;
      saved.set({ path: check.path });
      path = check.path;
      show({ path, problem: null, freeBytes: check.freeBytes }, reading);
      onChosen();
      return { status: "chosen", previous };
    },

    async setDownloads(enabled: boolean): Promise<DownloadsChange> {
      if (enabled) {
        const { carpeta } = await look();
        if (!carpeta || carpeta.problem) return "no-folder";
      }
      return (await saveDownloads(enabled)) ? "saved" : "failed";
    },
  };
}
