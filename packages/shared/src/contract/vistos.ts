import { z } from "zod";
import {
  calificacionStep,
  maxCalificacion,
  maxVistosPorPeticion,
  minCalificacion,
  ordenesDeVistos,
  type TramoDeCalificacion,
  tramosDeCalificacion,
  vistosPorTanda,
} from "../constants/vistos.ts";
import { fichaKey } from "../fichas.ts";
import {
  buscadoEn,
  type FichaParams,
  fichaParamsPath,
  fichaRef,
  suEstado,
  suTipo,
  tipoDeAnime,
} from "./catalogo.ts";
import { seguimiento } from "./seguimiento.ts";

/**
 * `GET`: el índice de los Vistos del Usuario de la sesión, con lo justo para reconocerlos. Con la versión que ya se
 * tiene en `If-None-Match`, como `vistosEtag`, responde 304 si no cambió nada.
 */
export const vistosPath = "/vistos";
export const vistosEtag = (version: number) => `"${version}"`;
/**
 * `PUT`: marca como Visto el Anime de esa Ficha, y deja de seguirlo. Vale para todas las Fichas del Anime, que
 * tiene que estar finalizado. Repetirlo solo cambia la Calificación, salvo que se siga otra vez: entonces pasa a
 * recién marcado.
 *
 * `PATCH`: cambia solo la Calificación de uno que ya es Visto, aunque haya vuelto a emisión. Si no lo es,
 * responde 404.
 *
 * Los dos responden con `vistoGuardado`.
 *
 * `DELETE`: le quita la marca, con su Calificación. Si se seguía al marcarlo, se vuelve a seguir como estaba,
 * salvo que ya se siga otra vez. Responde con `vistoQuitado`. Repetirlo no hace nada más.
 */
export const vistoPath = (ficha: FichaParams) => `${vistosPath}/${fichaParamsPath(ficha)}`;
/**
 * `POST`: "Ya lo terminé". Deja de seguir uno que ya es Visto, que pasa a recién marcado con la Calificación que
 * tenga. Si no lo es, responde 404, y si no está finalizado, 409. Repetirlo no hace nada más. Responde con
 * `vistoGuardado`.
 */
export const vistoTerminadoPath = (ficha: FichaParams) => `${vistoPath(ficha)}/terminado`;

export const calificacion = z
  .number()
  .min(minCalificacion)
  .max(maxCalificacion)
  .multipleOf(calificacionStep);

export const vistoRequest = z.object({ calificacion });
export type VistoRequest = z.infer<typeof vistoRequest>;

/** Uno de la lista, con lo que enseña su card. Hay uno por Anime. La Ficha, el título y la imagen son los del primer Sitio que lo tiene. */
export const visto = fichaRef.extend({
  /** Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. */
  fichas: z.array(fichaRef).min(1),
  /** Las demás que tiene en Sitios apagados, si hay alguna: no se enseñan ni se visitan. */
  apagadas: z.array(fichaRef).optional(),
  title: z.string(),
  imageUrl: z.string().nullable(),
  tipo: suTipo,
  estado: suEstado,
  calificacion: z.number(),
});
export type Visto = z.infer<typeof visto>;

/** Lo que se sabe de cada Visto sin pedir la lista: para reconocerlo en otras pantallas y para su Detalle. */
export const vistoEnIndice = visto
  .pick({ fichas: true, apagadas: true, calificacion: true })
  .extend({
    buscadoEn,
    /** Cuándo se marcó, o cuándo lo terminó por última vez si lo volvió a seguir. */
    markedAt: z.iso.datetime(),
    /** El Episodio de inicio con el que volvería a "Estoy viendo", si se seguía al marcarlo. */
    startEpisodio: z.number().optional(),
  });
export type VistoEnIndice = z.infer<typeof vistoEnIndice>;

/** Sube en 1 con cada cambio en los Vistos de un Usuario, desde donde sea. Si es la misma, no cambió ninguno. */
const version = z.number().int().min(0);

export const indiceDeVistos = z.object({ version, vistos: z.array(vistoEnIndice) });
export type IndiceDeVistos = z.infer<typeof indiceDeVistos>;

/** Un cambio guardado, y la versión en la que quedaron los Vistos. */
export const vistoGuardado = z.object({ version, visto: vistoEnIndice });
export type VistoGuardado = z.infer<typeof vistoGuardado>;

/** `seguimiento`: con el que queda un Anime al dejar de ser Visto, o `null` si no se sigue. */
export const vistoQuitado = z.object({ version, seguimiento: seguimiento.nullable() });
export type VistoQuitado = z.infer<typeof vistoQuitado>;

const tramos = Object.keys(tramosDeCalificacion) as TramoDeCalificacion[];
/** Varios valores en un solo parámetro, separados por comas. Sin él, ninguno. */
const lista = <T extends string>(one: z.ZodType<T, T>) =>
  z
    .string()
    .default("")
    .transform((text) => (text === "" ? [] : (text.split(",") as T[])))
    .pipe(z.array(one));

/** Qué Vistos se piden, en qué orden y desde dónde. Sin nada marcado en un filtro, pasan todos. */
export const tandaDeVistosQuery = z
  .object({
    orden: z.enum(ordenesDeVistos),
    calificaciones: lista(z.enum(tramos)),
    tipos: lista(tipoDeAnime),
    cuantos: z.coerce.number().int().min(1).max(maxVistosPorPeticion).default(vistosPorTanda),
    /** La Ficha del último que ya se tiene: se piden los que van detrás. */
    despues: z
      .string()
      .transform((key) => {
        const [sitio, slug] = key.split("/");
        return { sitio, slug };
      })
      .pipe(fichaRef)
      .optional(),
    /** Con `despues`, la versión de los que ya se tienen. */
    version: z.coerce.number().pipe(version).optional(),
  })
  .refine(({ despues, version }) => (despues === undefined) === (version === undefined));
export type TandaDeVistosQuery = z.infer<typeof tandaDeVistosQuery>;

/**
 * `GET`: unos cuantos Vistos, con todo lo que enseña su card. Responde 409 si los Vistos cambiaron desde la versión
 * que se tiene: seguir desde ahí podría repetir alguno, o saltárselo.
 */
export const tandaDeVistosRoute = `${vistosPath}/tanda`;
export function tandaDeVistosPath(query: TandaDeVistosQuery) {
  const { calificaciones, tipos, despues, version } = query;
  // Ningún valor tiene nada que codificar.
  const params = [
    `orden=${query.orden}`,
    `cuantos=${query.cuantos}`,
    calificaciones.length > 0 && `calificaciones=${calificaciones.join()}`,
    tipos.length > 0 && `tipos=${tipos.join()}`,
    despues && `despues=${fichaKey(despues)}`,
    version !== undefined && `version=${version}`,
  ];
  return `${tandaDeVistosRoute}?${params.filter(Boolean).join("&")}`;
}

export const tandaDeVistos = z.object({
  version,
  vistos: z.array(visto),
  /** Cuántos traerá la siguiente tanda, `vistosPorTanda` como mucho. Con 0, no hay más. */
  siguen: z.number().int().min(0),
});
export type TandaDeVistos = z.infer<typeof tandaDeVistos>;
