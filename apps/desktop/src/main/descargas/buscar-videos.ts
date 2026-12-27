import type { AnimeConTitulo } from "../../shared/sitios.ts";
import type { Validacion } from "../../shared/validar.ts";
import { DiskError, type DiskFile, type Root } from "../file-guard.ts";
import type { Carpetas } from "./carpetas.ts";
import type { OpenRoot } from "./descargar.ts";
import { episodioOfFile } from "./nombres.ts";

export type VideosEncontrados =
  /** El video de cada Episodio, por su número. */
  | { status: "read"; videos: ReadonlyMap<number, DiskFile> }
  | Extract<Validacion, { status: "no-folder" | "unreadable" }>;

/**
 * Busca los videos de un Anime en la Carpeta raíz, por su nombre y con el título de cualquiera de sus Fichas.
 * No mira si están enteros, ni cambia nada en el disco. Lo siguiente que baje irá a la carpeta donde estén.
 */
export type BuscarVideos = (fichas: AnimeConTitulo[]) => Promise<VideosEncontrados>;

interface BuscarVideosDependencies {
  openRoot: OpenRoot;
  carpetas: Pick<Carpetas, "findAll" | "adopt">;
}

/** Una carpeta del Anime, y lo que hay en ella. */
interface Carpeta {
  folder: string;
  files: DiskFile[];
  /** Ya era la de alguna de sus Fichas. */
  isKnown: boolean;
}

/** Manda la que ya usaba, si tiene algo: puede haber una Descarga a medias en ella. */
const isUsed = ({ isKnown, files }: Carpeta) => isKnown && files.length > 0;

export function createBuscarVideos({ openRoot, carpetas }: BuscarVideosDependencies): BuscarVideos {
  async function read(root: Root, fichas: AnimeConTitulo[]): Promise<Carpeta[]> {
    const found: Carpeta[] = [];
    for (const { folder, isKnown } of await carpetas.findAll(root, fichas)) {
      found.push({ folder, isKnown, files: await root.listFiles(folder) });
    }
    return found.toSorted((a, b) => Number(isUsed(b)) - Number(isUsed(a)));
  }

  return async function buscarVideos(fichas) {
    const opened = await openRoot();
    if (!opened.ok) return { status: "no-folder", path: opened.path, problem: opened.problem };
    try {
      const found = await read(opened.root, fichas);
      const now = await openRoot();
      // Se eligió otra mientras tanto: lo de esta ya no vale.
      if (!now.ok || now.root.path !== opened.root.path) return buscarVideos(fichas);
      const videos = new Map<number, DiskFile>();
      /** A la que irá lo siguiente. */
      let used = found.find(isUsed)?.folder;
      for (const { folder, files } of found) {
        for (const file of files) {
          const number = numberOf(file, fichas, folder);
          if (number === null) continue;
          used ??= folder;
          if (!videos.has(number)) videos.set(number, file);
        }
      }
      if (used !== undefined) carpetas.adopt(fichas, used);
      return { status: "read", videos };
    } catch (error) {
      if (!(error instanceof DiskError)) throw error;
      console.error("No se pudo buscar en la Carpeta raíz:", error);
      return { status: "unreadable", path: error.path };
    }
  };
}

/** De qué Episodio es un video, con el título de cualquiera de las Fichas de su Anime. */
function numberOf(file: DiskFile, fichas: AnimeConTitulo[], folder: string) {
  for (const ficha of fichas) {
    const number = episodioOfFile(file, ficha, folder);
    if (number !== null) return number;
  }
  return null;
}
