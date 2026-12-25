import { type AnimeNuevo, hasFicha } from "@rice-anime/shared";

/** Los Animes nuevos, como se conocen en este Dispositivo. */
export interface AnimesNuevosState {
  /** Lo último que se pudo cargar. Vacía si no hay ninguno; `null` si no se sabe. */
  animes: AnimeNuevo[] | null;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noAnimesNuevos: AnimesNuevosState = { animes: null, failed: false };

/** ¿Es el mismo Anime? Puede que ya se muestre por otra de sus Fichas. */
export const isSameAnime = (a: AnimeNuevo, b: AnimeNuevo) =>
  b.fichas.some((ficha) => hasFicha(a, ficha));

/** Del más nuevo al más antiguo, como los da la API. */
const isBefore = (a: AnimeNuevo, b: AnimeNuevo) =>
  a.since === b.since ? a.slug < b.slug : a.since > b.since;

/** Con ese Anime en su lugar. Si ya estaba, se queda donde está. */
export function withAnime(animes: AnimeNuevo[], anime: AnimeNuevo) {
  if (animes.some((one) => isSameAnime(one, anime))) return animes;
  const next = animes.findIndex((one) => isBefore(anime, one));
  return animes.toSpliced(next < 0 ? animes.length : next, 0, anime);
}

export const withoutAnime = (animes: AnimeNuevo[], anime: AnimeNuevo) =>
  animes.filter((one) => !isSameAnime(one, anime));
