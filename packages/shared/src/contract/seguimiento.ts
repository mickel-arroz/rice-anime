import { z } from "zod";
import {
  type FichaParams,
  fichaAnterior,
  fichaParamsPath,
  fichaRef,
  suEstado,
  suTipo,
} from "./catalogo.ts";

/** `GET`: los Seguimientos del Usuario de la sesión, del más reciente al más antiguo. */
export const seguimientosPath = "/seguimientos";
/**
 * `PUT`: sigue el Anime de esa Ficha, o cambia su Episodio de inicio. `DELETE`: deja de seguirlo. Vale
 * para todas las Fichas del Anime.
 */
export const seguimientoPath = (ficha: FichaParams) =>
  `${seguimientosPath}/${fichaParamsPath(ficha)}`;

/**
 * El Episodio de inicio de "solo nuevos": el que sigue al último no especial publicado. Si el Anime
 * todavía no tiene ninguno, el 1.
 */
export const nextEpisodio = (last: number | null) => (last ?? 0) + 1;

export const seguimientoRequest = z.object({
  /** Un Episodio especial no puede ser el de inicio, así que es un entero. */
  startEpisodio: z.number().int().min(0).max(100_000),
});
export type SeguimientoRequest = z.infer<typeof seguimientoRequest>;

/**
 * Uno por Anime. La Ficha, el título y la imagen son los del primer Sitio que lo tiene, aunque se
 * siguiera desde otro; los Episodios, los de todas sus Fichas.
 */
export const seguimiento = fichaRef.extend({
  /** Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. */
  fichas: z.array(fichaRef).min(1),
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores: z.array(fichaAnterior).optional(),
  /** Ya se buscó en el Sitio principal, y ahí no está. */
  isSoloEnRespaldo: z.boolean(),
  title: z.string(),
  imageUrl: z.string().nullable(),
  tipo: suTipo,
  estado: suEstado,
  startEpisodio: z.number(),
  createdAt: z.iso.datetime(),
  /** El último Episodio no especial del Catálogo, o `null` si no hay ninguno. */
  lastEpisodio: z
    .object({
      number: z.number(),
      detectedAt: z.iso.datetime(),
      /** Cuándo salió, si se sabe: no de uno que ya estaba al leer su Anime por primera vez. */
      publishedAt: z.iso.datetime().optional(),
    })
    .nullable(),
  /** Los números de los últimos Episodios, especiales incluidos, de menor a mayor. */
  recentEpisodios: z.array(z.number()),
  /**
   * Los anteriores a esos, si los hay, para una card ancha. Van aparte porque la 1.0.0 dibuja todos los recientes,
   * quepan o no.
   */
  previousEpisodios: z.array(z.number()).optional(),
});
export type Seguimiento = z.infer<typeof seguimiento>;

export const seguimientos = z.array(seguimiento);
