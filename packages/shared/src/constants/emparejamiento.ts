import { dayMs } from "./unidades.ts";

/**
 * Cuánto se pueden separar los últimos Episodios de dos Fichas del mismo Anime: un Sitio puede ir
 * por detrás del otro, pero otra temporada se separa más.
 */
export const maxEpisodiosApart = 2;
/**
 * Lo que vale una búsqueda que no emparejó nada. El otro Sitio puede publicarlo más tarde, y lo que dijo una
 * PC que se equivocó no se queda para siempre.
 */
export const busquedaValidMs = 7 * dayMs;
