import { kib } from "./unidades.ts";

export const maxTitleLength = 300;
export const maxDescriptionLength = 5000;
/** Qué es un Anime relacionado, como lo escribe su Sitio. Más largo no es una relación, sino otra cosa. */
export const maxRelacionLength = 40;
/** Episodios por petición. Un Anime más largo se sube por partes. */
export const maxEpisodiosPerUpload = 200;
/** De sobra para una parte llena de Episodios, o para los Últimos agregados. */
export const maxUploadBytes = 256 * kib;

/** Lo que tarda en pedir la siguiente página de Episodios, para no cargar a jkanime. */
export const jkanimeListPauseMs = 300;
/** Cuántos trae cada página. Si jkanime lo cambia, se nota y se lee la lista completa. */
export const jkanimeListPageSize = 16;

/** Cuántos Episodios recientes trae cada Seguimiento de la lista. */
export const recentEpisodiosCount = 9;
/** Cuántos trae como mucho, con los anteriores a esos: los que caben en su card en una pantalla 4K. */
export const cardEpisodiosCount = 64;
/** Cuántos Episodios muestra la cuadrícula a la vez. */
export const episodioRangeSize = 100;
