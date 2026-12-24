import { z } from "zod";

/*
 * El Catálogo lo comparten todos los Usuarios y cualquiera puede escribir en él, así que lo que se
 * sube tiene límites de tamaño y solo puede llevar a los sitios de jkanime.
 */

const jkanimeUrl = "https://jkanime.net/";
/** De dónde salen las imágenes de jkanime. */
export const jkanimeImagesUrl = "https://cdn.jkdesa.com/";

export const maxTitleLength = 300;
export const maxDescriptionLength = 5000;
/** Episodios por petición. Un Anime más largo se sube por partes. */
export const maxEpisodiosPerUpload = 200;

/** `GET`: el Anime con sus Episodios. `PUT`: sube lo que se leyó de él en jkanime. */
export const animePath = (slug: string) => `/animes/${slug}`;

/** jkanime los hace con el título completo: hay alguno de más de 200 caracteres. */
export const animeSlug = z
  .string()
  .max(300)
  .regex(/^[\w-]+$/);

/** El número de un Episodio, tal como lo publica jkanime. Puede tener decimales. */
export const episodioNumber = z
  .number()
  .min(0)
  .max(99_999)
  .refine((number) => /^\d+(\.\d{1,3})?$/.test(String(number)), "Tiene demasiados decimales");

/** La página de un Episodio, con la forma que le da jkanime. */
export const episodioUrl = (slug: string, number: number) => `${jkanimeUrl}${slug}/${number}/`;

export const episodioUpload = z.object({
  number: episodioNumber,
  url: z
    .string()
    .max(500)
    .regex(/^https:\/\/jkanime\.net\/[\w-]+\/\w[\w.-]*\/$/),
});
export type EpisodioUpload = z.infer<typeof episodioUpload>;

export const imageUrl = z
  .string()
  .max(500)
  .startsWith(jkanimeImagesUrl)
  .regex(/^[^\s\\]*$/);

/**
 * La lista de Episodios de jkanime la última vez que se leyó hasta el final. Con ella se piden solo
 * los que faltan. No se deduce del Catálogo, que conserva los Episodios que jkanime quita.
 */
export const listedEpisodios = z.object({
  count: z.number().int().min(0).max(100_000),
  /** El número del último de la lista, o `null` si estaba vacía. */
  last: episodioNumber.nullable(),
});
export type ListedEpisodios = z.infer<typeof listedEpisodios>;

/** Lo que se leyó de un Anime en jkanime. Lo que falte (`null`) no borra lo guardado. */
export const animeUpload = z.object({
  title: z.string().trim().min(1).max(maxTitleLength),
  imageUrl: imageUrl.nullable(),
  description: z
    .string()
    .trim()
    .max(maxDescriptionLength)
    .transform((text) => text || null)
    .nullable(),
  episodios: z.array(episodioUpload).max(maxEpisodiosPerUpload),
  /** Solo con la última parte: dice que la lista ya está completa en el Catálogo. */
  listed: listedEpisodios.optional(),
});
export type AnimeUpload = z.infer<typeof animeUpload>;

/** ¿Todos los Episodios son de ese Anime? Si no, se podría cambiar a dónde llevan los de otro. */
export const episodiosBelongTo = (slug: string, episodios: EpisodioUpload[]) =>
  episodios.every(({ url }) => url.startsWith(`${jkanimeUrl}${slug}/`));

export const episodio = z.object({
  number: z.number(),
  url: z.string(),
  /** Episodio especial: su número no es entero. */
  special: z.boolean(),
  /** Cuándo se detectó por primera vez. La pone la API y nunca cambia. */
  detectedAt: z.iso.datetime(),
});
export type Episodio = z.infer<typeof episodio>;

export const anime = z.object({
  slug: animeSlug,
  title: z.string(),
  imageUrl: z.string().nullable(),
  description: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** `null` si su lista todavía no se ha leído completa. */
  listed: listedEpisodios.nullable(),
  /** De menor a mayor número. */
  episodios: z.array(episodio),
});
export type Anime = z.infer<typeof anime>;
