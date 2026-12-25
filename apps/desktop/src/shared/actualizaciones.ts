/** Por qué hay que instalarla a mano. */
export type ManualInstall =
  /** Exigiría una firma de pago. */
  | "macos"
  | "deb"
  /** Una AppImage en una carpeta en la que la app no puede escribir. */
  | "appimage"
  /** Se cerró para instalarla sola, y al volver a abrirse seguía en la de antes. */
  | "failed";

/** Hay una versión nueva, y le toca al Usuario. */
export type VersionNueva =
  /** Ya se descargó: se instala al reiniciar. */
  | { name: "ready"; version: string }
  | { name: "available"; version: string; install: ManualInstall };

export type ActualizacionStatus =
  /** Corre desde el código fuente. */
  | { name: "unsupported" }
  | { name: "never" }
  /** `known` es la que ya había antes de buscar otra vez. */
  | { name: "checking"; known: VersionNueva | null }
  | { name: "up-to-date" }
  /** `totalBytes` es `null` hasta que empieza a llegar. */
  | { name: "downloading"; version: string; percent: number; totalBytes: number | null }
  | VersionNueva
  | { name: "restarting"; version: string }
  /** `known` es la que ya había, que sigue sirviendo. */
  | { name: "check-failed"; known: VersionNueva | null }
  | { name: "download-failed"; version: string };

export interface ActualizacionesState {
  /** La de esta copia. */
  version: string;
  /** Cuándo se buscó por última vez, sin contar las que fallaron. */
  checkedAt: string | null;
  status: ActualizacionStatus;
}

/**
 * La versión nueva que espera al Usuario, también mientras se busca otra vez o si no se pudo buscar.
 */
export function versionNueva(status: ActualizacionStatus): VersionNueva | null {
  switch (status.name) {
    case "checking":
    case "check-failed":
      return status.known;
    case "ready":
    case "available":
      return status;
    default:
      return null;
  }
}

/** La app está con ello: no se puede buscar otra vez. */
export const isUpdating = ({ name }: ActualizacionStatus) =>
  name === "checking" || name === "downloading" || name === "restarting";
