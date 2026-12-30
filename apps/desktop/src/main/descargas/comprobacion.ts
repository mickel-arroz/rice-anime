import { fichaKey } from "@rice-anime/shared";
import type { ArchivoProblem } from "../../shared/descargas.ts";
import type { AnimeConTitulo } from "../../shared/sitios.ts";
import { DiskError, type DiskFile, type Root } from "../file-guard.ts";
import type { Carpetas } from "./carpetas.ts";
import type { OpenRoot } from "./descargar.ts";
import { episodioOfFile } from "./nombres.ts";
import { type Operacion, openIn } from "./operacion.ts";

/** El archivo de una Descarga exitosa, como quedó al terminar. Lo que no se sabe es `null`. */
export interface ArchivoEsperado {
  number: number;
  /** La carpeta donde quedó, dentro de la Carpeta raíz. */
  folder: string | null;
  name: string | null;
  sizeBytes: number | null;
}

/** Lo que hay ahora en el disco. `path` es `null` si no está. */
export interface ArchivoVisto {
  path: string | null;
  problem: ArchivoProblem | null;
}

/**
 * Comprueba que los archivos de un Anime sigan en su carpeta, y los devuelve en el mismo orden.
 * `null` si no se puede saber; por ejemplo, porque la Carpeta raíz está en un disco desconectado.
 */
export type Comprobar = (
  anime: AnimeConTitulo,
  esperados: ArchivoEsperado[],
  operacion?: Operacion,
) => Promise<ArchivoVisto[] | null>;

interface ComprobarDependencies {
  openRoot: OpenRoot;
  carpetas: Pick<Carpetas, "find">;
}

export function createComprobar({ openRoot, carpetas }: ComprobarDependencies): Comprobar {
  return async (anime, esperados, operacion = {}) => {
    const { opened, isReused } = await openIn(operacion, openRoot);
    try {
      if (!opened.ok) return null;
      const { root } = opened;
      const folder = await carpetas.find(root, anime);
      const files = folder === null ? [] : await root.listFiles(folder);
      const byName = new Map(files.map((file) => [file.name, file]));
      const byNumber = Map.groupBy(files, (file) => episodioOfFile(file, anime, folder ?? ""));
      const enOtras = await listOthers(root, folder, esperados);
      return esperados.map(({ number, name, sizeBytes, ...esperado }) => {
        // Se le pudo cambiar el nombre sin que deje de ser el mismo.
        const own = name === null ? undefined : byName.get(name);
        const other = enOtras.get(esperado.folder)?.find((file) => file.name === name);
        const found = [own, ...(byNumber.get(number) ?? []), other].filter((file) => !!file);
        const same = found.find((file) => sizeBytes === null || file.sizeBytes === sizeBytes);
        const file = same ?? found[0];
        return { path: file?.path ?? null, problem: same ? null : file ? "changed" : "missing" };
      });
    } catch (error) {
      if (!(error instanceof DiskError)) throw error;
      console.error(`No se pudieron comprobar los archivos de ${fichaKey(anime)}:`, error);
      // Si ya no está, que se sepa.
      if (isReused) await openRoot();
      return null;
    }
  };
}

/**
 * Lo que hay en las demás carpetas donde quedó alguno: al Validar, puede que el Anime tuviera videos en la que
 * lleva el título de otra de sus Fichas.
 */
async function listOthers(root: Root, folder: string | null, esperados: ArchivoEsperado[]) {
  const wanted = new Set(esperados.map((one) => one.folder));
  wanted.delete(folder);
  const found = new Map<string | null, DiskFile[]>();
  if (wanted.size === 0) return found;
  for (const other of await root.listFolders()) {
    if (wanted.has(other)) found.set(other, await root.listFiles(other));
  }
  return found;
}
