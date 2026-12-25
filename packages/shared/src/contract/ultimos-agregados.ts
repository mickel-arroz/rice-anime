import { z } from "zod";
import { maxTitleLength } from "../constants/catalogo.ts";
import { animesAgregadosUpload } from "./animes-nuevos.ts";
import {
  episodioNumber,
  fichaKey,
  fichaRef,
  foreignImage,
  hasOwnImage,
  imageUrl,
} from "./catalogo.ts";
import { revisionPath } from "./revision.ts";

/**
 * `GET`: la lista que leyó la última Revisión, en el orden de su Sitio. Vacía si no hubo ninguna.
 * `PUT`: la del Sitio principal, que volvió después de la Revisión. Solo reemplaza a la del de respaldo, y si
 * nadie está revisando: si no, un 409.
 */
export const ultimosAgregadosPath = "/ultimos-agregados";
/**
 * `PUT`: lo que la Revisión en curso leyó en el inicio de un Sitio (`inicioUpload`). Reemplaza la lista,
 * guarda en el Catálogo lo que no tuviera y añade los Animes nuevos a los que ya había. Como lo demás que
 * sube, solo puede el Dispositivo que tiene el candado, y lo renueva.
 */
export const revisionUltimosAgregadosPath = `${revisionPath}${ultimosAgregadosPath}`;

/** Un Episodio de la lista. */
export const ultimoAgregado = fichaRef
  .extend({
    /** El título del Anime. */
    title: z.string().trim().min(1).max(maxTitleLength),
    number: episodioNumber,
    /** La que trae la página de inicio, que no es la portada del Anime. */
    imageUrl: imageUrl.nullable(),
    /** Cuándo lo publicó su Sitio, si se sabe. Solo va al subirla. */
    publishedAt: z.iso.datetime().optional(),
  })
  .refine(hasOwnImage, foreignImage);
export type UltimoAgregado = z.infer<typeof ultimoAgregado>;

export const ultimosAgregados = z.array(ultimoAgregado);
/** Un Sitio siempre tiene alguno: una lista vacía es que no se leyó bien, y no borra la guardada. */
export const ultimosAgregadosUpload = ultimosAgregados
  .min(1)
  .max(500)
  .refine(
    (list) => new Set(list.map((one) => `${fichaKey(one)}/${one.number}`)).size === list.length,
    "Repite un Episodio",
  );

/** Lo que se lee en la página de inicio de un Sitio, en una sola visita. */
export const inicioUpload = z.object({
  ultimos: ultimosAgregadosUpload,
  nuevos: animesAgregadosUpload,
});
export type InicioUpload = z.infer<typeof inicioUpload>;
