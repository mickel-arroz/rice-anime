import { z } from "zod";
import {
  expectedEpisodio,
  type FichaParams,
  fichaParamsPath,
  fichaRef,
  listedEpisodios,
  sitioId,
} from "./catalogo.ts";

/*
 * La Revisión: una sola cada 4 horas para todo el sistema, y el Usuario puede pedirla antes. La hace
 * el Dispositivo que toma el candado. Nada de esto dice qué Usuario sigue cada Anime, ni quién está revisando.
 */

/** `GET`: cómo va la Revisión. */
export const revisionPath = "/revision";
/** `POST`: intenta tomar el candado. */
export const revisionLockPath = `${revisionPath}/lock`;
/** `POST`: lo mismo cuando la pide el Usuario, que no tiene que esperar las 4 horas. */
export const revisionManualLockPath = `${revisionLockPath}/manual`;
/**
 * `PUT`: sube lo que se leyó de una Ficha, por partes, como al Catálogo. Solo puede el Dispositivo
 * que tiene el candado, y cada parte se lo renueva. Un 409 es que ya no lo tiene.
 */
export const revisionFichaPath = (ficha: FichaParams) =>
  `${revisionPath}/fichas/${fichaParamsPath(ficha)}`;
/**
 * `GET`: los Animes con algún Episodio que el primer Sitio que lo tiene ya debería haber publicado, y no está. Se pide después
 * de leer sus Fichas, y solo puede el Dispositivo que tiene el candado.
 */
export const revisionAtrasadosPath = `${revisionPath}/atrasados`;
/** `POST`: termina la Revisión y suelta el candado. Un 409 es que ya no lo tiene. */
export const revisionEndPath = `${revisionPath}/end`;

export const revisionStatus = z.object({
  /** La hora de la API: el reloj de un Dispositivo puede estar mal. */
  now: z.iso.datetime(),
  /** Cuándo terminó la última Revisión completada, o `null` si no ha habido ninguna. */
  lastCompletedAt: z.iso.datetime().nullable(),
  /** Desde cuándo se puede hacer la siguiente. `null` es que ya. */
  nextAt: z.iso.datetime().nullable(),
  /** Desde cuándo la puede pedir el Usuario. `null` es que ya. */
  manualAt: z.iso.datetime().nullable(),
  /**
   * Cuándo se guardó la última lista de Últimos agregados, o `null` si no hay ninguna. También la
   * cambia una Revisión que después se canceló.
   */
  ultimosAt: z.iso.datetime().nullable(),
  /** Quién revisa ahora: el Dispositivo que pregunta (`here`), otro, o nadie. */
  running: z.enum(["here", "elsewhere"]).nullable(),
});
export type RevisionStatus = z.infer<typeof revisionStatus>;

export const fichaPorRevisar = fichaRef.extend({
  listed: listedEpisodios.nullable(),
  /** El siguiente que debería publicar su Sitio. `null` si no se espera ninguno, o no se sabe. */
  expected: expectedEpisodio.nullable(),
  /** Lo leyó hace menos de una hora una Revisión que se canceló: no hace falta repetirlo. */
  alreadyRevised: z.boolean(),
});
export type FichaPorRevisar = z.infer<typeof fichaPorRevisar>;

/** Un Anime con algún Seguimiento, por su Ficha del primer Sitio que lo tiene. */
export const revisionFicha = fichaPorRevisar.extend({
  /**
   * Las que tiene además en los Sitios siguientes, en su orden: de cada uno una, o varias si cada Usuario la corrigió
   * a su manera. Solo hacen falta si el suyo no se puede leer.
   */
  respaldos: z.array(fichaPorRevisar),
});
export type RevisionFicha = z.infer<typeof revisionFicha>;

/** Un Anime que va atrasado en el primer Sitio que lo tiene, por su Ficha de ahí. */
export const animeAtrasado = fichaRef.extend({
  title: z.string(),
  /** Las que tiene en los Sitios siguientes, en su orden, donde puede que ya esté. */
  respaldos: z.array(fichaPorRevisar),
  /** Toca buscarlo en algún Sitio siguiente. Es lo que leen la 1.2.0 y las anteriores. */
  needsSearch: z.boolean(),
  /** En cuáles, en su orden. Solo viene si hay varios siguientes: si no, es el único que hay. */
  porBuscar: z.array(sitioId).optional(),
  /**
   * Los Episodios que le faltan: el que ya debería haber publicado (`esperado`), que puede estar en otra de sus
   * Fichas, y uno de en medio (`saltado`), que no está en ninguna. También viene solo si hay varios siguientes: se
   * para en el primero que los tenga.
   */
  faltan: z.object({ esperado: z.number().nullable(), saltado: z.number().nullable() }).optional(),
});
export type AnimeAtrasado = z.infer<typeof animeAtrasado>;
export const animesAtrasados = z.array(animeAtrasado);

export const revisionLock = z.object({
  status: revisionStatus,
  /** Las Fichas que hay que revisar, o `null` si no se concedió el candado. */
  fichas: z.array(revisionFicha).nullable(),
});
export type RevisionLock = z.infer<typeof revisionLock>;

/**
 * Solo una Revisión completada cuenta para las 4 horas. Tiene que haber subido los Últimos
 * agregados: si no, un 400, y conserva el candado.
 */
export const revisionEnd = z.object({ result: z.enum(["completed", "cancelled"]) });
export type RevisionEnd = z.infer<typeof revisionEnd>;
