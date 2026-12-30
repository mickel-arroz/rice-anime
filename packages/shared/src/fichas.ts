import { episodioPaths, fichaPaths, sitioOf } from "./constants/sitios.ts";
import type { FichaRef } from "./contract/catalogo.ts";
import type { FichasDeAnime } from "./contract/fichas-de-anime.ts";

/*
 * Lo que se hace con las Fichas y sus Episodios sin validar nada. Va aparte del contrato porque lo usa la ventana
 * de la app: así no carga zod al abrirse.
 */

/** Una Ficha en un solo texto. Queda en los datos guardados: no se cambia. */
export const fichaKey = ({ sitio, slug }: FichaRef) => `${sitio}/${slug}`;
export const isSameFicha = (a: FichaRef, b: FichaRef) => a.sitio === b.sitio && a.slug === b.slug;

/** Las Fichas de un Anime. */
interface ConFichas {
  fichas: FichaRef[];
  /** Las suyas de Sitios apagados. No se enseñan, pero lo guardado a nombre de ellas es de ese Anime. */
  apagadas?: FichaRef[] | undefined;
}

/** Si es una de las Fichas de ese Anime. */
export const hasFicha = ({ fichas, apagadas = [] }: ConFichas, ficha: FichaRef) =>
  [...fichas, ...apagadas].some((one) => isSameFicha(one, ficha));

/** Si es el Anime de esas Fichas: basta con que tenga una. */
export const hasSomeFicha = (anime: ConFichas, fichas: FichaRef[]) =>
  fichas.some((ficha) => hasFicha(anime, ficha));

/** Las que tiene el Anime, en el orden de los Sitios. */
export const refsOf = ({ sitios }: Pick<FichasDeAnime, "sitios">): FichaRef[] =>
  sitios.flatMap(({ sitio, ficha }) => (ficha ? [{ sitio, slug: ficha.slug }] : []));

/** Episodio especial: su número no es entero. */
export const isSpecial = (number: number) => !Number.isInteger(number);

/**
 * El Episodio de inicio de "solo nuevos": el que sigue al último no especial publicado. Si el Anime
 * todavía no tiene ninguno, el 1.
 */
export const nextEpisodio = (last: number | null) => (last ?? 0) + 1;

/** La página de una Ficha en su Sitio. */
export const fichaUrl = ({ sitio, slug }: FichaRef) => sitioOf(sitio).url + fichaPaths[sitio](slug);

/**
 * La página de un Episodio en su Sitio. Sale siempre de aquí y nunca de lo que se sube: así, la de un
 * Episodio no puede llevar a otro.
 */
export const episodioUrl = ({ sitio, slug }: FichaRef, number: number) =>
  sitioOf(sitio).url + episodioPaths[sitio](slug, number);

/** Con lo que se comparan dos nombres. Solo quedan letras, sin acentos y en minúsculas, y números. */
export const nameKey = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

/** ¿Es el mismo título? Uno sin ninguna letra ni número no se parece a ninguno. */
export const isSameTitle = (a: string, b: string) => nameKey(a) !== "" && nameKey(a) === nameKey(b);
