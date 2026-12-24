import type { AnimeEnCola } from "@rice-anime/shared";

/** Las Descargas de esta PC. */
export interface DescargasState {
  /** Lo que le toca, en orden. `null` si no se sabe todavía, o si esta PC no descarga. */
  cola: AnimeEnCola[] | null;
  /** Cuándo fue la última Sincronización que salió bien, según el reloj de esta PC. */
  syncedAt: string | null;
  /** La última Sincronización falló: puede haber Episodios nuevos que aquí no se ven. */
  failed: boolean;
}

export const noDescargas: DescargasState = { cola: null, syncedAt: null, failed: false };
