import { z } from "zod";
import { animeSlug, episodioNumber } from "./catalogo.ts";

/**
 * `GET`: los Episodios atrasados del Dispositivo que hace la petición, que son las Descargas que le
 * tocan. Vacía si no descarga.
 */
export const descargasPath = "/descargas";

/** Los Episodios de un Anime que un Dispositivo tiene que descargar. */
export const animeEnCola = z.object({
  slug: animeSlug,
  title: z.string(),
  startEpisodio: z.number(),
  /** De menor a mayor, y nunca vacía. */
  episodios: z.array(episodioNumber).min(1),
});
export type AnimeEnCola = z.infer<typeof animeEnCola>;

/** La cola de un Dispositivo, en orden: Anime por Anime, y de cada uno, lo más antiguo primero. */
export const cola = z.array(animeEnCola);

/** Cómo terminó una Descarga: exitosa, fallida o cancelada. Lo demás es local del Dispositivo. */
export const descargaResult = z.enum(["completed", "failed", "cancelled"]);
export type DescargaResult = z.infer<typeof descargaResult>;
