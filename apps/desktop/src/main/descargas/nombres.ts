/*
 * Cómo se llaman las carpetas y los archivos de las Descargas, y cómo se reconocen los que ya
 * estaban. Son funciones puras: el disco lo toca solo `file-guard.ts`.
 */

/** Lo que hace falta de un Anime para encontrar su carpeta. */
export interface AnimeNames {
  slug: string;
  title: string;
}

/** Deja margen para los límites de Windows: 255 por nombre y 260 por ruta. */
export const maxCarpetaLength = 80;

/** Con lo que se comparan dos nombres. Solo quedan letras, sin acentos y en minúsculas, y números. */
export const nameKey = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

/** Nombres que Windows reserva para dispositivos, también con una extensión. */
const reservedName = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i;

/** Un nombre que admite cualquier sistema, de `max` caracteres como mucho. */
export function safeName(name: string, max = maxCarpetaLength) {
  const cut = name
    .normalize("NFC")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: Windows no los admite en un nombre.
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    // Un corte puede dejar la mitad de un carácter, y Windows quita los puntos y espacios finales.
    .replace(/[\uD800-\uDBFF]$/, "")
    .replace(/[. ]+$/, "");
  return reservedName.test(cut) ? `${cut}_` : cut;
}

/** El título, o el slug si el título no tiene ninguna letra ni número. */
const nameSource = ({ slug, title }: AnimeNames) => (nameKey(title) ? title : slug);

/** La carpeta que le toca a un Anime dentro de la Carpeta raíz. */
export const carpetaName = (anime: AnimeNames) => safeName(nameSource(anime));

/** ¿Es la carpeta de ese Anime, aunque el nombre no sea idéntico? */
export function isCarpetaOf(folder: string, anime: AnimeNames) {
  const folderKey = nameKey(folder);
  if (!folderKey) return false;
  const animeKey = nameKey(nameSource(anime));
  if (folderKey === animeKey || folderKey === nameKey(carpetaName(anime))) return true;
  // Solo pudo quedar cortada si llegó al máximo; si no, "Naruto" sería "Naruto Shippuden".
  return folder.length >= maxCarpetaLength && animeKey.startsWith(folderKey);
}

/** El nombre de un Episodio, sin extensión: solo su número, con al menos 2 dígitos. */
export const episodioFileName = (number: number) => String(number).padStart(2, "0");

const videoFile = /^(.+)\.(mp4|m4v|mkv|webm|avi|mov|wmv|flv|mpe?g)$/i;
/** Un número al final, tras la palabra "Episodio" si la hay, y tras lo que venga antes. */
const numbered =
  /^(?<before>.*?)[\s._#-]*(?:(?<!\p{L})(?:episodio|episode|ep|cap[ií]tulo|cap)[\s._#-]*)?(?<number>\d+(?:\.\d+)?)$/iu;

/**
 * ¿Es el video de ese Episodio, en la carpeta de su Anime? Solo si lo dice sin ambigüedad: el número,
 * y como mucho "Episodio" o el título delante. Ante la duda, no.
 */
export function isEpisodioFile(
  { name, sizeBytes }: { name: string; sizeBytes: number },
  number: number,
  anime: AnimeNames,
) {
  const stem = videoFile.exec(name.normalize("NFC"))?.[1]?.trim();
  const found = stem && numbered.exec(stem)?.groups;
  if (!found || sizeBytes === 0 || Number(found.number) !== number) return false;
  return !found.before || isCarpetaOf(found.before, anime);
}
