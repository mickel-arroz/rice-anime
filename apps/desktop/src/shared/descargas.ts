import type { AnimeEnCola } from "@rice-anime/shared";

/** Las medidas de un video, en píxeles. */
export interface Resolution {
  width: number;
  height: number;
}

/** En qué va la Descarga en curso. */
export type DescargaStage =
  /**
   * Busca el Enlace directo. `servidor` es el que prueba, desde el 1; `null` mientras lee la página del
   * Episodio, que puede quedarse esperando la Verificación anti-bots.
   */
  | { name: "resolving"; servidor: { position: number; total: number } | null }
  | {
      name: "downloading";
      receivedBytes: number;
      /** `null` si el Servidor de video no lo dice. */
      totalBytes: number | null;
      /** `null` hasta que se pueda medir. */
      bytesPerSecond: number | null;
    }
  | { name: "verifying" };

/** Un Episodio que esta PC baja o ya bajó. */
export interface EpisodioDescarga {
  slug: string;
  title: string;
  number: number;
  /** El Episodio de inicio de su Seguimiento cuando empezó. */
  startEpisodio: number;
}

export interface DescargaEnCurso extends EpisodioDescarga {
  stage: DescargaStage;
}

/** Una Descarga exitosa. */
export interface DescargaExitosa extends EpisodioDescarga {
  path: string;
  /** Ya estaba en el disco, así que no se bajó. */
  alreadyOnDisk: boolean;
  finishedAt: string;
}

/** Las Descargas de esta PC. */
export interface DescargasState {
  /**
   * Lo que le toca, en orden, sin la que está en curso. `null` si no se sabe todavía, o si esta PC no
   * descarga.
   */
  cola: AnimeEnCola[] | null;
  /** Cuándo fue la última Sincronización que salió bien, según el reloj de esta PC. */
  syncedAt: string | null;
  /** La última Sincronización falló: puede haber Episodios nuevos que aquí no se ven. */
  failed: boolean;
  current: DescargaEnCurso | null;
  /** Las últimas exitosas de cada Anime, de la más reciente a la más antigua. */
  recent: DescargaExitosa[];
}

export const noDescargas: DescargasState = {
  cola: null,
  syncedAt: null,
  failed: false,
  current: null,
  recent: [],
};
