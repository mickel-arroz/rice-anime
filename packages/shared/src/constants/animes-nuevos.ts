import { dayMs } from "./unidades.ts";

/** Lo que un Anime es nuevo. La API lo cuenta con su reloj. */
export const animeNuevoMs = 7 * dayMs;

/**
 * Las Fichas que un Dispositivo recuerda para no volver a avisar de su Anime. Sobran: son las de los
 * Animes nuevos de 7 días y las de los que sigue el Usuario.
 */
export const maxFichasVistas = 2000;
