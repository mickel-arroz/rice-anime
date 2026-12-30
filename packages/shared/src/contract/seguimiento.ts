import { z } from "zod";
import {
  buscadoEn,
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
  /** Las demás que tiene en Sitios apagados, si hay alguna: no se enseñan ni se visitan. */
  apagadas: z.array(fichaRef).optional(),
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores: z.array(fichaAnterior).optional(),
  buscadoEn,
  /** Está en un solo Sitio, que no es el primero: ya se buscó en los demás, y no estaba. */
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
