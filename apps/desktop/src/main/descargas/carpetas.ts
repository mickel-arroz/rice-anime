import { type FichaRef, fichaKey, fichaRef, maxCarpetaLength, sitioOf } from "@rice-anime/shared";
import { z } from "zod";
import type { AnimeConTitulo } from "../../shared/sitios.ts";
import { conCarpetasDeF5 } from "../datos-de-f5.ts";
import { DiskError, type Root } from "../file-guard.ts";
import { createJsonFile } from "../json-file.ts";
import { carpetaName, isCarpetaOf, safeName } from "./nombres.ts";

const carpetasSchema = conCarpetasDeF5(z.record(z.string(), z.string()));

export type Carpetas = ReturnType<typeof createCarpetas>;

/**
 * La carpeta de cada Anime dentro de la Carpeta raíz. Recuerda, por su Ficha, la que usa cada uno, y
 * eso manda sobre los nombres. Es de la computadora, no de un Usuario: el disco es el mismo.
 */
export function createCarpetas(file: string) {
  const saved = createJsonFile(file, carpetasSchema, {});

  const remember = (ficha: FichaRef, folder: string) => {
    const key = fichaKey(ficha);
    const known = saved.get();
    if (known[key] === folder) return folder;
    // Las demás Fichas de su Anime siguen con la misma.
    const same = Object.keys(known).filter((other) => known[other] === known[key]);
    saved.set({ ...known, ...Object.fromEntries([...same, key].map((one) => [one, folder])) });
    return folder;
  };
  /** Las que usan los demás Animes, en minúsculas: hay sistemas que no las distinguen. */
  const taken = (ficha: FichaRef) =>
    Object.values(saved.get())
      .filter((folder) => folder !== saved.get()[fichaKey(ficha)])
      .map((folder) => folder.toLowerCase());

  return {
    /** Las Fichas que usan esa carpeta. */
    fichasOf: (folder: string): FichaRef[] =>
      Object.entries(saved.get()).flatMap(([key, used]) => {
        const [sitio, slug] = key.split("/");
        const parsed = fichaRef.safeParse({ sitio, slug });
        return used === folder && parsed.success ? [parsed.data] : [];
      }),

    /** Son del mismo Anime: la que no tenga carpeta usa la que ya tenía otra. Devuelve si alguna la usa ahora. */
    share(fichas: FichaRef[]): boolean {
      const known = saved.get();
      const folder = fichas.map((ficha) => known[fichaKey(ficha)]).find((one) => one !== undefined);
      const missing = fichas.filter((ficha) => known[fichaKey(ficha)] === undefined);
      if (folder === undefined || missing.length === 0) return false;
      const added = missing.map((ficha) => [fichaKey(ficha), folder]);
      saved.set({ ...known, ...Object.fromEntries(added) });
      return true;
    },

    /** Una ya no es del Anime de las demás: si usaba su carpeta, la próxima vez tendrá la suya. */
    release(quitada: FichaRef, siguen: FichaRef[]) {
      const { [fichaKey(quitada)]: folder, ...rest } = saved.get();
      if (folder === undefined || !siguen.some((one) => rest[fichaKey(one)] === folder)) return;
      saved.set(rest);
    },

    /** La que ya tiene ese Anime, aunque su nombre no sea idéntico, o `null`. */
    async find(root: Root, anime: AnimeConTitulo): Promise<string | null> {
      const folders = await root.listFolders();
      const known = saved.get()[fichaKey(anime)];
      if (known !== undefined && folders.includes(known)) return known;
      const others = taken(anime);
      const free = folders.filter((folder) => !others.includes(folder.toLowerCase()));
      const found =
        free.find((folder) => folder === nameWithSitio(anime)) ??
        free.find((folder) => folder === nameWithSlug(anime)) ??
        free.find((folder) => isCarpetaOf(folder, anime));
      return found === undefined ? null : remember(anime, found);
    },

    /** Crea la de un Anime que no tiene. */
    async create(root: Root, anime: AnimeConTitulo): Promise<string> {
      // Dos títulos pueden cambiar solo en un signo, o ser iguales hasta el corte.
      const others = taken(anime);
      const isShared = others.some((folder) => isCarpetaOf(folder, anime));
      const longer = [nameWithSlug(anime), nameWithSitio(anime)];
      const names = isShared ? longer : [carpetaName(anime), ...longer];
      for (const name of names) {
        if (others.includes(name.toLowerCase())) continue;
        if (await root.createFolder(name)) return remember(anime, name);
      }
      throw new DiskError("foreign-file", carpetaName(anime));
    },
  };
}

/** El nombre con el slug añadido. De uno muy largo queda el final, que es donde suelen cambiar. */
const nameWithSlug = (anime: AnimeConTitulo) =>
  withSuffix(anime, ` (${anime.slug.slice(-maxCarpetaLength / 2)})`);

/** También con su Sitio: el mismo slug puede estar en dos. */
const nameWithSitio = (anime: AnimeConTitulo) =>
  withSuffix(anime, ` (${anime.slug.slice(-maxCarpetaLength / 2)}, ${sitioOf(anime.sitio).name})`);

function withSuffix(anime: AnimeConTitulo, suffix: string) {
  return safeName(carpetaName(anime), maxCarpetaLength - suffix.length) + suffix;
}
