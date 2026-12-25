import { z } from "zod";
import { maxTitleLength } from "../constants/catalogo.ts";
import {
  type FichaParams,
  fichaKey,
  fichaParamsPath,
  fichaRef,
  foreignImage,
  hasOwnImage,
  imageUrl,
} from "./catalogo.ts";
import { fichaPorRevisar, revisionPath } from "./revision.ts";

/**
 * `GET`: los Animes nuevos del Usuario de la sesión, del más nuevo al más antiguo. Solo los que ya tienen
 * algún Episodio, no sigue ni descartó.
 */
export const animesNuevosPath = "/animes-nuevos";
/**
 * `PUT`: descarta el Anime de esa Ficha, que deja de salir entre los nuevos del Usuario. `DELETE`: lo deshace.
 * Vale para todas las Fichas del Anime, y repetirlos no es un error.
 */
export const descartePath = (ficha: FichaParams) =>
  `${animesNuevosPath}/descartados/${fichaParamsPath(ficha)}`;
/**
 * `GET`: las Fichas de los que falta saber algo para mostrarlos: sus Episodios, su carátula o desde cuándo
 * son nuevos. Son de los que trajo la Revisión en curso, o de alguno que ya no está en la lista. Se pide después de leer las seguidas, y solo puede el Dispositivo que tiene el candado.
 */
export const revisionAnimesNuevosPath = `${revisionPath}${animesNuevosPath}`;

/** Un Anime que un Sitio acaba de añadir, como lo lee la Revisión. */
export const animeAgregado = fichaRef
  .extend({
    title: z.string().trim().min(1).max(maxTitleLength),
    /** Su carátula, si el Sitio la da ahí. */
    imageUrl: imageUrl.nullable(),
    /** Cuándo lo añadió su Sitio. Sin ella, cuenta desde que se vio. */
    addedAt: z.iso.datetime().optional(),
  })
  .refine(hasOwnImage, foreignImage);
export type AnimeAgregado = z.infer<typeof animeAgregado>;

/** Puede no haber ninguno. */
export const animesAgregadosUpload = z
  .array(animeAgregado)
  .max(500)
  .refine((list) => new Set(list.map(fichaKey)).size === list.length, "Repite un Anime");

/** Uno por Anime, con el título y la carátula de su Ficha del primer Sitio que lo tiene. */
export const animeNuevo = fichaRef.extend({
  /** Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. */
  fichas: z.array(fichaRef).min(1),
  title: z.string(),
  imageUrl: z.string().nullable(),
  /** Desde cuándo es nuevo, según el reloj de la API. */
  since: z.iso.datetime(),
  /** El Usuario lo descartó y lo deshizo: ya lo conoce, aunque fuera en otro Dispositivo. */
  isRestored: z.boolean().optional(),
});
export type AnimeNuevo = z.infer<typeof animeNuevo>;
export const animesNuevos = z.array(animeNuevo);

/** Las que falta leer. */
export const animesNuevosPorLeer = z.array(fichaPorRevisar);
