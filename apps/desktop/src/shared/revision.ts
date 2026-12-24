/** Cómo va la Revisión global, vista desde este Dispositivo. Las horas son las de su reloj. */
export interface RevisionState {
  /** Cuándo terminó la última Revisión completada, o `null` si no ha habido ninguna. */
  lastCompletedAt: string | null;
  /** Desde cuándo toca la siguiente. `null` es que ya. */
  nextAt: string | null;
  running: RevisionRunning | null;
  /** La última que intentó este Dispositivo se canceló porque nadie pasó la verificación. */
  missedVerification: boolean;
}

/** Quién revisa ahora. De otro Dispositivo no se sabe cuál es, ni por dónde va. */
export type RevisionRunning =
  /** `read`: Animes ya revisados, de `total`. */
  { by: "here"; read: number; total: number } | { by: "elsewhere" };
