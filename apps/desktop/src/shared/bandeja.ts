/** La bandeja del sistema en esta PC. */
export interface BandejaState {
  /** El escritorio muestra iconos de bandeja. Si no, cerrar la ventana la minimiza. */
  isSupported: boolean;
  /** Falta que el Usuario se entere de que no los muestra. */
  isNoticePending: boolean;
}

/** Cómo se le dice en cada sistema: en macOS los iconos van arriba. */
export const bandejaName = (system: string) =>
  system === "macOS" ? "la barra de menús" : "la bandeja del sistema";
