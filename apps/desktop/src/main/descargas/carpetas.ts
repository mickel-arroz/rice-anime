import { maxCarpetaLength } from "@rice-anime/shared";
import { z } from "zod";
import { DiskError, type Root } from "../file-guard.ts";
import { createJsonFile } from "../json-file.ts";
import { type AnimeNames, carpetaName, isCarpetaOf, safeName } from "./nombres.ts";

const carpetasSchema = z.record(z.string(), z.string());

export type Carpetas = ReturnType<typeof createCarpetas>;

/**
 * La carpeta de cada Anime dentro de la Carpeta raíz. Recuerda, por su slug, la que usa cada uno, y
 * eso manda sobre los nombres. Es de la computadora, no de un Usuario: el disco es el mismo.
 */
export function createCarpetas(file: string) {
  const saved = createJsonFile(file, carpetasSchema, {});

  const remember = (slug: string, folder: string) => {
    if (saved.get()[slug] !== folder) saved.set({ ...saved.get(), [slug]: folder });
    return folder;
  };
  /** Las que usan los demás Animes. */
  const taken = (slug: string) =>
    Object.entries(saved.get())
      .filter(([owner]) => owner !== slug)
      .map(([, folder]) => folder);

  return {
    /** La que ya tiene ese Anime, aunque su nombre no sea idéntico, o `null`. */
    async find(root: Root, anime: AnimeNames): Promise<string | null> {
      const folders = await root.listFolders();
      const known = saved.get()[anime.slug];
      if (known !== undefined && folders.includes(known)) return known;
      const others = new Set(taken(anime.slug).map((folder) => folder.toLowerCase()));
      const free = folders.filter((folder) => !others.has(folder.toLowerCase()));
      const found =
        free.find((folder) => folder === nameWithSlug(anime)) ??
        free.find((folder) => isCarpetaOf(folder, anime));
      return found === undefined ? null : remember(anime.slug, found);
    },

    /** Crea la de un Anime que no tiene. */
    async create(root: Root, anime: AnimeNames): Promise<string> {
      // Dos títulos pueden cambiar solo en un signo, o ser iguales hasta el corte.
      const isShared = taken(anime.slug).some((folder) => isCarpetaOf(folder, anime));
      const names = isShared ? [nameWithSlug(anime)] : [carpetaName(anime), nameWithSlug(anime)];
      for (const name of names) {
        if (await root.createFolder(name)) return remember(anime.slug, name);
      }
      throw new DiskError("foreign-file", carpetaName(anime));
    },
  };
}

/** El nombre con el slug añadido. De uno muy largo queda el final, que es donde suelen cambiar. */
function nameWithSlug(anime: AnimeNames) {
  const suffix = ` (${anime.slug.slice(-maxCarpetaLength / 2)})`;
  return safeName(carpetaName(anime), maxCarpetaLength - suffix.length) + suffix;
}
