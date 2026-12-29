import { z } from "zod";
import { maxTitleLength } from "../constants/catalogo.ts";
import { fichaKey } from "../fichas.ts";
import {
  fichaRef,
  foreignImage,
  hasOwnImage,
  imageUrl,
  suEstado,
  suTipo,
  tipoDeAnime,
} from "./catalogo.ts";
import { fichaPorRevisar, revisionPath } from "./revision.ts";

/**
 * `GET`: los Animes nuevos del Usuario de la sesión, del más nuevo al más antiguo. Solo los que ya tienen
 * algún Episodio, no sigue ni descartó.
 */
export const animesNuevosPath = "/animes-nuevos";
/**
 * `PUT`: descarta un Anime, que deja de salir entre los nuevos del Usuario, o lo deshace. Repetirlo no es un
 * error.
 */
export const descartesPath = `${animesNuevosPath}/descartes`;
/**
 * `GET`: las Fichas de los que falta saber algo para mostrarlos: sus Episodios, su carátula, su tipo o desde
 * cuándo son nuevos. Son de los que trajo la Revisión en curso, o de alguno que ya no está en la lista. Se
 * pide después de leer las seguidas, y solo puede el Dispositivo que tiene el candado.
 */
export const revisionAnimesNuevosPath = `${revisionPath}${animesNuevosPath}`;

/** Un Alta, como la lee la Revisión. */
export const alta = fichaRef
  .extend({
    title: z.string().trim().min(1).max(maxTitleLength),
    /** Su carátula, si el Sitio la da ahí. */
    imageUrl: imageUrl.nullable(),
    /** Si el Sitio lo dice ahí. Sin él, se conserva el que ya se supiera. */
    tipo: tipoDeAnime.optional(),
    /** Cuándo lo añadió su Sitio. Sin ella, cuenta desde que se detectó. */
    addedAt: z.iso.datetime().optional(),
  })
  .refine(hasOwnImage, foreignImage);
export type Alta = z.infer<typeof alta>;

/** Puede no haber ninguno. */
export const altasUpload = z
  .array(alta)
  .max(500)
  .refine((list) => new Set(list.map(fichaKey)).size === list.length, "Repite un Anime");

/** Uno por Anime, con el título y la carátula de su Ficha del primer Sitio que lo tiene. */
export const animeNuevo = fichaRef.extend({
  /**
   * Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. También las que se llaman igual
   * y todavía no están emparejadas.
   */
  fichas: z.array(fichaRef).min(1),
  title: z.string(),
  imageUrl: z.string().nullable(),
  tipo: suTipo,
  estado: suEstado,
  /**
   * Cuántos Episodios tiene, especiales incluidos. El que está en varias Fichas cuenta una vez. No va si no se ha
   * leído la lista de ninguna.
   */
  episodioCount: z.number().optional(),
  /** Desde cuándo es nuevo, según el reloj de la API. */
  since: z.iso.datetime(),
  /** El Usuario lo descartó y lo deshizo: ya lo conoce, aunque fuera en otro Dispositivo. */
  isRestored: z.boolean().optional(),
});
export type AnimeNuevo = z.infer<typeof animeNuevo>;
export const animesNuevos = z.array(animeNuevo);

/** Las que falta leer. */
export const animesNuevosPorLeer = z.array(fichaPorRevisar);

export const descarteRequest = z.object({
  /** Las que se le conocen al Anime. Vale también para las que tenga emparejadas, ahora o después. */
  fichas: z.array(fichaRef).min(1).max(20),
  /** `false` lo deshace. */
  isDiscarded: z.boolean(),
});
export type DescarteRequest = z.infer<typeof descarteRequest>;
