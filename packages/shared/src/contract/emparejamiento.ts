import { z } from "zod";
import { maxEpisodiosApart } from "../constants/emparejamiento.ts";
import { type FichaParams, fichaParamsPath, fichaRef, fichaSlug } from "./catalogo.ts";

/*
 * Emparejar: decir que dos Fichas de Sitios distintos son el mismo Anime. Lo que se empareja aquí es
 * automático y vale para todos los Usuarios, así que la API lo comprueba con lo que hay en el Catálogo.
 */

const emparejamientosPath = "/emparejamientos";
/** `GET`: los Animes que el Usuario sigue y que falta buscar en ese Sitio. */
export const porEmparejarPath = (sitio: string) => `${emparejamientosPath}/faltan/${sitio}`;
/** `PUT`: lo que se encontró al buscar esa Ficha en otro Sitio. Las dos tienen que estar en el Catálogo. */
export const emparejamientoPath = (ficha: FichaParams, otroSitio: string) =>
  `${emparejamientosPath}/${fichaParamsPath(ficha)}/${otroSitio}`;

/** La Ficha que se sigue. Con el título se busca en el otro Sitio. */
export const fichaPorEmparejar = fichaRef.extend({ title: z.string() });
export type FichaPorEmparejar = z.infer<typeof fichaPorEmparejar>;
export const porEmparejar = z.array(fichaPorEmparejar);

export const emparejamientoRequest = z.discriminatedUnion("found", [
  /** El único candidato, con su slug en el otro Sitio. */
  z.object({ found: z.literal("one"), slug: fichaSlug }),
  /** Ese Anime no está en el otro Sitio. */
  z.object({ found: z.literal("none") }),
  /** Hay más de un candidato, o el que hay no es claro. */
  z.object({ found: z.literal("unclear") }),
]);
export type EmparejamientoRequest = z.infer<typeof emparejamientoRequest>;

/**
 * Cómo quedó: emparejada, sin Ficha en el otro Sitio, o sin poder decidirlo. Su valor queda guardado.
 */
export const emparejamientoResult = z.enum(["paired", "missing", "unclear"]);
export type EmparejamientoResult = z.infer<typeof emparejamientoResult>;

/** Lo que decidió la API: un candidato que no es claro queda como `unclear`. */
export const emparejamiento = z.object({ result: emparejamientoResult });
export type Emparejamiento = z.infer<typeof emparejamiento>;

/** Con lo que se comparan dos nombres. Solo quedan letras, sin acentos y en minúsculas, y números. */
export const nameKey = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

/** ¿Es el mismo título? Uno sin ninguna letra ni número no se parece a ninguno. */
export const isSameTitle = (a: string, b: string) => nameKey(a) !== "" && nameKey(a) === nameKey(b);

/** El primer Episodio de una Ficha y el último, por su número. */
export interface Numeracion {
  first: number;
  last: number;
}

/** ¿Cuadran las numeraciones de dos Fichas? Si no, el mismo número puede ser otro Episodio. */
export const isSameNumeracion = (a: Numeracion, b: Numeracion) =>
  a.first === b.first && Math.abs(a.last - b.last) <= maxEpisodiosApart;

type FichaLeida = { slug: string; title: string; numeracion: Numeracion | null };

/** ¿Está claro que son el mismo Anime? `numeracion` es `null` si no se sabe entera, o no hay Episodios. */
export const isClearMatch = (a: FichaLeida, b: FichaLeida) =>
  (a.slug === b.slug || isSameTitle(a.title, b.title)) &&
  a.numeracion !== null &&
  b.numeracion !== null &&
  isSameNumeracion(a.numeracion, b.numeracion);
