import { z } from "zod";
import { type FichaParams, fichaParamsPath, fichaRef } from "./catalogo.ts";

/** `GET`: los Seguimientos del Usuario de la sesión, del más reciente al más antiguo. */
export const seguimientosPath = "/seguimientos";
/** `PUT`: sigue el Anime de esa Ficha, o cambia su Episodio de inicio. `DELETE`: deja de seguirlo. */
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

/** Con la Ficha que se sigue. Lo que sale del Catálogo es de ella. */
export const seguimiento = fichaRef.extend({
  title: z.string(),
  imageUrl: z.string().nullable(),
  startEpisodio: z.number(),
  createdAt: z.iso.datetime(),
  /** El último Episodio no especial del Catálogo, o `null` si no hay ninguno. */
  lastEpisodio: z.object({ number: z.number(), detectedAt: z.iso.datetime() }).nullable(),
  /** Los números de los últimos Episodios, especiales incluidos, de menor a mayor. */
  recentEpisodios: z.array(z.number()),
});
export type Seguimiento = z.infer<typeof seguimiento>;

export const seguimientos = z.array(seguimiento);
