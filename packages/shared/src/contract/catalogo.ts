import { z } from "zod";
import {
  maxDescriptionLength,
  maxEpisodiosPerUpload,
  maxTitleLength,
} from "../constants/catalogo.ts";
import { type SitioId, sitioOf, sitios } from "../constants/sitios.ts";

/*
 * El Catálogo lo comparten todos los Usuarios y cualquiera puede escribir en él, así que lo que se
 * sube tiene límites de tamaño y no elige a qué páginas lleva.
 */

export const sitioId = z.enum(sitios.map(({ id }) => id));

/** Los Sitios los hacen con el título completo: hay alguno de más de 200 caracteres. */
export const fichaSlug = z
  .string()
  .max(300)
  .regex(/^[\w-]+$/);

/** De qué Ficha se habla. El mismo slug en dos Sitios son dos Fichas. */
export const fichaRef = z.object({ sitio: sitioId, slug: fichaSlug });
export type FichaRef = z.infer<typeof fichaRef>;

/** Una Ficha en un solo texto. Queda en los datos guardados: no se cambia. */
export const fichaKey = ({ sitio, slug }: FichaRef) => `${sitio}/${slug}`;
export const isSameFicha = (a: FichaRef, b: FichaRef) => a.sitio === b.sitio && a.slug === b.slug;

/** Si es una de las Fichas de ese Anime. */
export const hasFicha = ({ fichas }: { fichas: FichaRef[] }, ficha: FichaRef) =>
  fichas.some((one) => isSameFicha(one, ficha));

/**
 * Una Ficha que el Usuario quitó de un Anime, según el reloj de la API. Las Descargas que salieron de ella
 * hasta entonces siguen siendo de ese Anime.
 */
export const fichaAnterior = fichaRef.extend({ removedAt: z.iso.datetime() });
export type FichaAnterior = z.infer<typeof fichaAnterior>;

/** Lo que dice de qué Ficha es una ruta. En la API son los nombres de sus parámetros. */
export type FichaParams = Record<keyof FichaRef, string>;
/** El final de las rutas que son de una Ficha. */
export const fichaParamsPath = ({ sitio, slug }: FichaParams) => `${sitio}/${slug}`;

/** `GET`: la Ficha con sus Episodios. `PUT`: sube lo que se leyó de ella en su Sitio. */
export const fichaPath = (ficha: FichaParams) => `/fichas/${fichaParamsPath(ficha)}`;

/** El número de un Episodio, tal como lo publica su Sitio. Puede tener decimales. */
export const episodioNumber = z
  .number()
  .min(0)
  .max(99_999)
  .refine((number) => /^\d+(\.\d{1,3})?$/.test(String(number)), "Tiene demasiados decimales");

/** Episodio especial: su número no es entero. */
export const isSpecial = (number: number) => !Number.isInteger(number);

/** La forma que le da cada Sitio a la página de una Ficha, desde su raíz. */
export const fichaPaths: Record<SitioId, (slug: string) => string> = {
  animeav1: (slug) => `media/${slug}`,
  jkanime: (slug) => `${slug}/`,
};

/** La página de una Ficha en su Sitio. */
export const fichaUrl = ({ sitio, slug }: FichaRef) => sitioOf(sitio).url + fichaPaths[sitio](slug);

/** La forma que le da cada Sitio a la página de un Episodio, desde su raíz. */
export const episodioPaths: Record<SitioId, (slug: string, number: number) => string> = {
  animeav1: (slug, number) => `media/${slug}/${number}`,
  jkanime: (slug, number) => `${slug}/${number}/`,
};

/**
 * La página de un Episodio en su Sitio. Sale siempre de aquí y nunca de lo que se sube: así, la de un
 * Episodio no puede llevar a otro.
 */
export const episodioUrl = ({ sitio, slug }: FichaRef, number: number) =>
  sitioOf(sitio).url + episodioPaths[sitio](slug, number);

export const episodioUpload = z.object({
  number: episodioNumber,
  /** Cuándo lo publicó su Sitio, si se sabe. */
  publishedAt: z.iso.datetime().optional(),
});
export type EpisodioUpload = z.infer<typeof episodioUpload>;

/** Solo de su Sitio: quien la usa lo comprueba con `hasOwnImage`. */
export const imageUrl = z
  .string()
  .max(500)
  .regex(/^[^\s\\]*$/);

/** Si trae una imagen, es de su Sitio. */
export const hasOwnImage = (one: { sitio: SitioId; imageUrl: string | null }) =>
  one.imageUrl === null || one.imageUrl.startsWith(sitioOf(one.sitio).imagesUrl);
export const foreignImage = "No es una imagen de su Sitio";

/**
 * La lista de Episodios de una Ficha la última vez que se leyó hasta el final. Con ella se piden solo
 * los que faltan. No se deduce del Catálogo, que conserva los Episodios que su Sitio quita.
 */
export const listedEpisodios = z.object({
  count: z.number().int().min(0).max(100_000),
  /** El número del último de la lista, o `null` si estaba vacía. */
  last: episodioNumber.nullable(),
});
export type ListedEpisodios = z.infer<typeof listedEpisodios>;

/** El siguiente Episodio de un Anime en emisión, y cuándo debería publicarlo su Sitio. */
export const expectedEpisodio = z.object({ number: episodioNumber, at: z.iso.datetime() });
export type ExpectedEpisodio = z.infer<typeof expectedEpisodio>;

/** Qué es un Anime, con las mismas palabras para todos los Sitios. */
export const tipoDeAnime = z.enum(["series", "movie", "ova", "ona", "special"]);
export type TipoDeAnime = z.infer<typeof tipoDeAnime>;

/**
 * Si un Anime que ya comenzó va a tener más Episodios, según su Sitio. Uno por estrenar no tiene ninguno de
 * los dos.
 */
export const estadoDeAnime = z.enum(["airing", "finished"]);
export type EstadoDeAnime = z.infer<typeof estadoDeAnime>;

/**
 * El tipo y el estado de un Anime al consultarlos: el de su Ficha del primer Sitio que lo diga. No están si
 * ninguno lo dice, o si la API usa uno que esta versión no conoce; el estado, tampoco sin ningún Episodio.
 */
export const suTipo = tipoDeAnime.optional().catch(undefined);
export const suEstado = estadoDeAnime.optional().catch(undefined);

const upload = z.object({
  title: z.string().trim().min(1).max(maxTitleLength),
  imageUrl: imageUrl.nullable(),
  description: z
    .string()
    .trim()
    .max(maxDescriptionLength)
    .transform((text) => text || null)
    .nullable(),
  /** `null` es que no se espera ninguno. Sin él no se sabe, y se conserva el guardado. */
  expected: expectedEpisodio.nullable().optional(),
  /** Manda la última lectura: `null` es que su Sitio no dice ninguno que se use, y borra el guardado. */
  tipo: tipoDeAnime.nullable(),
  estado: estadoDeAnime.nullable(),
  episodios: z.array(episodioUpload).max(maxEpisodiosPerUpload),
  /** Solo con la última parte: dice que la lista ya está completa en el Catálogo. */
  listed: listedEpisodios.optional(),
});
export type FichaUpload = z.infer<typeof upload>;

/** Lo que se leyó de una Ficha en ese Sitio. Lo que falte (`null`) no borra lo guardado. */
export const fichaUpload = (sitio: SitioId) =>
  upload.refine(({ imageUrl }) => hasOwnImage({ sitio, imageUrl }), foreignImage);

export const episodio = z.object({
  number: z.number(),
  /** Cuándo se detectó por primera vez. La pone la API y nunca cambia. */
  detectedAt: z.iso.datetime(),
});
export type Episodio = z.infer<typeof episodio>;

export const ficha = fichaRef.extend({
  title: z.string(),
  imageUrl: z.string().nullable(),
  description: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** Los que dice su Sitio, si se saben. */
  tipo: suTipo,
  estado: suEstado,
  /** `null` si su lista todavía no se ha leído completa. */
  listed: listedEpisodios.nullable(),
  /** `null` si no se espera ninguno o no se sabe. Sin él, la API es de antes y no lo dice. */
  expected: expectedEpisodio.nullable().optional(),
  /** De menor a mayor número. */
  episodios: z.array(episodio),
});
export type Ficha = z.infer<typeof ficha>;
