import { z } from "zod";
import { type FichaParams, fichaParamsPath, fichaRef, suEstado, suTipo } from "./catalogo.ts";
import { seguimiento } from "./seguimiento.ts";

/** `GET`: los Vistos del Usuario de la sesión, del más reciente al más antiguo. */
export const vistosPath = "/vistos";
/**
 * `PUT`: marca como Visto el Anime de esa Ficha, y deja de seguirlo. Vale para todas las Fichas del Anime, que
 * tiene que estar finalizado. Repetirlo solo cambia la Calificación, salvo que se siga otra vez: entonces pasa a
 * recién marcado.
 *
 * `PATCH`: cambia solo la Calificación de uno que ya es Visto, aunque haya vuelto a emisión. Si no lo es,
 * responde 404.
 *
 * `DELETE`: le quita la marca, con su Calificación. Si se seguía al marcarlo, se vuelve a seguir como estaba,
 * salvo que ya se siga otra vez. Responde con `vistoQuitado`. Repetirlo no hace nada más.
 */
export const vistoPath = (ficha: FichaParams) => `${vistosPath}/${fichaParamsPath(ficha)}`;

/** Las estrellas que puede tener una Calificación. */
export const minCalificacion = 1;
export const maxCalificacion = 5;
/** De cuánto en cuánto van. */
export const calificacionStep = 0.5;

export const calificacion = z
  .number()
  .min(minCalificacion)
  .max(maxCalificacion)
  .multipleOf(calificacionStep);

export const vistoRequest = z.object({ calificacion });
export type VistoRequest = z.infer<typeof vistoRequest>;

/** Uno por Anime. La Ficha, el título y la imagen son los del primer Sitio que lo tiene. */
export const visto = fichaRef.extend({
  /** Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. */
  fichas: z.array(fichaRef).min(1),
  title: z.string(),
  imageUrl: z.string().nullable(),
  tipo: suTipo,
  estado: suEstado,
  calificacion: z.number(),
  /** Cuándo se marcó, o cuándo lo terminó por última vez si lo volvió a seguir. */
  markedAt: z.iso.datetime(),
  /** El Episodio de inicio con el que volvería a "Estoy viendo", si se seguía al marcarlo. */
  startEpisodio: z.number().optional(),
});
export type Visto = z.infer<typeof visto>;

export const vistos = z.array(visto);

/** El Seguimiento con el que queda un Anime al dejar de ser Visto, o `null` si no se sigue. */
export const vistoQuitado = seguimiento.nullable();
