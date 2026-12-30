import { animeav1, jkanime, type SitioId, sitiosConocidos } from "../constants/sitios.ts";

/**
 * Cabecera con los Sitios que conoce la app, separados por comas. Va en todas sus peticiones: una app rechaza la
 * respuesta entera si trae uno que no conoce, así que la API no le manda nada de los demás.
 */
export const sitiosConocidosHeader = "x-sitios-conocidos";
/** Lo que dice esta versión. */
export const sitiosConocidosValue = sitiosConocidos.map(({ id }) => id).join();

/** Los que conocen la 1.2.0 y las anteriores, que no mandan la cabecera. No cambia al añadir otro Sitio. */
export const sitiosSinCabecera: readonly SitioId[] = [animeav1.id, jkanime.id];
