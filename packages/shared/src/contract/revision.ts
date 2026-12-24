import { z } from "zod";
import { animeSlug, listedEpisodios } from "./catalogo.ts";

/*
 * La Revisión: una sola cada 4 horas para todo el sistema. La hace el Dispositivo que toma el
 * candado. Nada de esto dice qué Usuario sigue cada Anime, ni quién está revisando.
 */

/** `GET`: cómo va la Revisión. */
export const revisionPath = "/revision";
/** `POST`: intenta tomar el candado. */
export const revisionLockPath = `${revisionPath}/lock`;
/**
 * `PUT`: sube lo que se leyó de un Anime, por partes, como al Catálogo. Solo puede el Dispositivo
 * que tiene el candado, y cada parte se lo renueva. Un 409 es que ya no lo tiene.
 */
export const revisionAnimePath = (slug: string) => `${revisionPath}/animes/${slug}`;
/** `POST`: termina la Revisión y suelta el candado. Un 409 es que ya no lo tiene. */
export const revisionEndPath = `${revisionPath}/end`;

export const revisionStatus = z.object({
  /** La hora de la API: el reloj de un Dispositivo puede estar mal. */
  now: z.iso.datetime(),
  /** Cuándo terminó la última Revisión completada, o `null` si no ha habido ninguna. */
  lastCompletedAt: z.iso.datetime().nullable(),
  /** Desde cuándo se puede hacer la siguiente. `null` es que ya. */
  nextAt: z.iso.datetime().nullable(),
  /** Quién revisa ahora: el Dispositivo que pregunta (`here`), otro, o nadie. */
  running: z.enum(["here", "elsewhere"]).nullable(),
});
export type RevisionStatus = z.infer<typeof revisionStatus>;

/** Un Anime con algún Seguimiento. */
export const revisionAnime = z.object({
  slug: animeSlug,
  listed: listedEpisodios.nullable(),
  /** Ya lo leyó una Revisión que no terminó: no hace falta volver a visitarlo. */
  alreadyRevised: z.boolean(),
});
export type RevisionAnime = z.infer<typeof revisionAnime>;

export const revisionLock = z.object({
  status: revisionStatus,
  /** Los Animes que hay que revisar, o `null` si no se concedió el candado. */
  animes: z.array(revisionAnime).nullable(),
});
export type RevisionLock = z.infer<typeof revisionLock>;

/** Solo una Revisión completada cuenta para las 4 horas. */
export const revisionEnd = z.object({ result: z.enum(["completed", "cancelled"]) });
export type RevisionEnd = z.infer<typeof revisionEnd>;
