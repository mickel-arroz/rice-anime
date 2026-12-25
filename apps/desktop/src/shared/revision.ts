/** Cómo va la Revisión global, vista desde este Dispositivo. Las horas son las de su reloj. */
export interface RevisionState {
  /** Cuándo terminó la última Revisión completada, o `null` si no ha habido ninguna. */
  lastCompletedAt: string | null;
  /** Desde cuándo toca la siguiente. `null` es que ya. */
  nextAt: string | null;
  running: RevisionRunning | null;
  /**
   * Por qué canceló el Sitio la última que intentó este Dispositivo: nadie pasó la verificación, no
   * respondió, o cambió su página. `null` si desde entonces alguna salió bien, aquí o en otro.
   */
  cancelledBy: "verification" | "unresponsive" | "changed" | null;
}

/** Quién revisa ahora. De otro Dispositivo no se sabe cuál es, ni por dónde va. */
export type RevisionRunning =
  /** `read`: Animes ya revisados, de `total`. */
  { by: "here"; read: number; total: number } | { by: "elsewhere" };
