import { z } from "zod";
import {
  episodio,
  type FichaParams,
  fichaAnterior,
  fichaPath,
  fichaRef,
  fichaSlug,
  sitioId,
  suEstado,
  suTipo,
} from "./catalogo.ts";
import { seguimientoRequest } from "./seguimiento.ts";

/*
 * Las Fichas de un Anime, como las ve un Usuario, y lo que corrige a mano. Lo que decide solo le afecta a
 * él, y manda sobre lo que se emparejó solo.
 */

/** `GET`: qué hay del Anime de esa Ficha en cada Sitio. */
export const fichasDeAnimePath = (ficha: FichaParams) => `${fichaPath(ficha)}/anime`;
/** `PUT`: cuál es su Ficha en ese Sitio, o que no hay ninguna. Responde como el `GET`. */
export const fichaDeAnimePath = (ficha: FichaParams, sitio: string) =>
  `${fichasDeAnimePath(ficha)}/${sitio}`;

/**
 * Por qué es esa Ficha, o por qué no hay:
 * - `own`: es la que el Anime ya tenía; por ejemplo, porque es la única.
 * - `paired`: se emparejó sola. `chosen`: la eligió el Usuario.
 * - `pending`: no se ha buscado en ese Sitio.
 * - `unclear`: hay varias parecidas. `missing`: no se encontró.
 * - `none`: el Usuario dijo que no está.
 */
export const fichaEstado = z.enum([
  "own",
  "paired",
  "chosen",
  "pending",
  "unclear",
  "missing",
  "none",
]);
export type FichaEstado = z.infer<typeof fichaEstado>;

export const fichaDeAnime = z.object({
  sitio: sitioId,
  estado: fichaEstado,
  /**
   * Se buscó y no se encontró, pero desde entonces salió otro Episodio o pasó mucho tiempo: puede que ya
   * esté, y toca buscarla otra vez.
   */
  isOutdated: z.boolean().optional(),
  /** `null` si el Anime no tiene ninguna en ese Sitio. */
  ficha: z
    .object({
      slug: fichaSlug,
      title: z.string(),
      imageUrl: z.string().nullable(),
      /** Su lista se leyó hasta el final alguna vez. Si no, solo se conocen Episodios sueltos. */
      isListed: z.boolean(),
      /** El menor y el mayor de los que se conocen, y cuándo se detectó el mayor. `null` si ninguno. */
      episodios: z
        .object({ first: z.number(), last: z.number(), lastDetectedAt: z.iso.datetime() })
        .nullable(),
    })
    .nullable(),
});
export type FichaDeAnime = z.infer<typeof fichaDeAnime>;

export const fichasDeAnime = z.object({
  /** Uno por Sitio activo, en su orden. */
  sitios: z.array(fichaDeAnime),
  /** Las que tiene en Sitios apagados, si hay alguna. */
  apagadas: z.array(fichaRef.extend({ title: z.string() })).optional(),
  /** Los de todas sus Fichas, de menor a mayor: el mismo número es el mismo Episodio. */
  episodios: z.array(episodio),
  /** Los números que solo tiene en Sitios apagados, si hay otros: se sabe qué fue de ellos, y no se pueden pedir. */
  noDisponibles: z.array(z.number()).optional(),
  tipo: suTipo,
  estado: suEstado,
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores: z.array(fichaAnterior).optional(),
  /** El Episodio que el primer Sitio que lo tiene ya debería haber publicado, y no está, si el Usuario sigue el Anime. */
  atraso: z
    .object({
      number: z.number(),
      /** Para cuándo se esperaba. `null` si se lo saltó: ya tiene el siguiente. */
      expectedAt: z.iso.datetime().nullable(),
    })
    .optional(),
});
export type FichasDeAnime = z.infer<typeof fichasDeAnime>;

export const fichaElegida = z.object({
  /** `null`: el Anime no está en ese Sitio. */
  slug: fichaSlug.nullable(),
  /**
   * El Episodio de inicio nuevo de su Seguimiento. Hace falta si la Ficha elegida no llega al que tiene;
   * sin él, la API no guarda nada.
   */
  startEpisodio: seguimientoRequest.shape.startEpisodio.optional(),
});
export type FichaElegida = z.infer<typeof fichaElegida>;
