import { fichaKey } from "@rice-anime/shared";
import type { ArchivoProblem } from "../../shared/descargas.ts";
import type { AnimeConTitulo } from "../../shared/sitios.ts";
import { DiskError, type DiskFile } from "../file-guard.ts";
import type { Carpetas } from "./carpetas.ts";
import type { OpenRoot } from "./descargar.ts";
import { episodioOfFile } from "./nombres.ts";

/** El archivo de una Descarga exitosa, como quedó al terminar. Lo que no se sabe es `null`. */
export interface ArchivoEsperado {
  number: number;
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
) => Promise<ArchivoVisto[] | null>;

interface ComprobarDependencies {
  openRoot: OpenRoot;
  carpetas: Pick<Carpetas, "find">;
}

export function createComprobar({ openRoot, carpetas }: ComprobarDependencies): Comprobar {
  /** Los archivos de su carpeta, y cómo se llama. */
  async function open(
    anime: AnimeConTitulo,
  ): Promise<{ folder: string; files: DiskFile[] } | null> {
    const opened = await openRoot();
    if (!opened.ok) return null;
    const folder = await carpetas.find(opened.root, anime);
    return folder === null
      ? { folder: "", files: [] }
      : { folder, files: await opened.root.listFiles(folder) };
  }

  return async (anime, esperados) => {
    try {
      const opened = await open(anime);
      if (!opened) return null;
      const { folder, files } = opened;
      const byName = new Map(files.map((file) => [file.name, file]));
      const byNumber = Map.groupBy(files, (file) => episodioOfFile(file, anime, folder));
      return esperados.map(({ number, name, sizeBytes }) => {
        // Se le pudo cambiar el nombre sin que deje de ser el mismo.
        const own = name === null ? undefined : byName.get(name);
        const found = [...(own ? [own] : []), ...(byNumber.get(number) ?? [])];
        const same = found.find((file) => sizeBytes === null || file.sizeBytes === sizeBytes);
        const file = same ?? found[0];
        return { path: file?.path ?? null, problem: same ? null : file ? "changed" : "missing" };
      });
    } catch (error) {
      if (!(error instanceof DiskError)) throw error;
      console.error(`No se pudieron comprobar los archivos de ${fichaKey(anime)}:`, error);
      return null;
    }
  };
}
