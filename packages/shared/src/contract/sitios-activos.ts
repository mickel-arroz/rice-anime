import { z } from "zod";
import { type Sitio, sitioOf } from "../constants/sitios.ts";
import { sitioId } from "./catalogo.ts";

/** Lo que dice la API de un Sitio activo. Su nombre y sus direcciones no: son siempre los que trae la app. */
export const sitioActivo = z.object({ id: sitioId, isLibre: z.boolean() });
export type SitioActivo = z.infer<typeof sitioActivo>;

/**
 * Los Sitios activos que se entienden de una lista, venga de la API o del disco, en su orden. Se mira uno a uno: el
 * que esta versión no conoce, el repetido o el dañado se saltan sin perder los demás. Vacía si no queda ninguno.
 */
export function readSitiosActivos(data: unknown): Sitio[] {
  const found = new Map<string, Sitio>();
  for (const one of Array.isArray(data) ? data : []) {
    const { data: activo } = sitioActivo.safeParse(one);
    if (activo && !found.has(activo.id))
      found.set(activo.id, { ...sitioOf(activo.id), isLibre: activo.isLibre });
  }
  return [...found.values()];
}
