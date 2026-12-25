/** Dónde hay que instalarla a mano: no se puede reemplazar sola. */
export type ManualInstall =
  /** Exigiría una firma de pago. */
  | "macos"
  | "deb"
  /** Una AppImage en una carpeta en la que la app no puede escribir. */
  | "appimage";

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
  | { name: "check-failed" }
  | { name: "download-failed"; version: string };

export interface ActualizacionesState {
  /** La de esta copia. */
  version: string;
  /** Cuándo se buscó por última vez, sin contar las que fallaron. */
  checkedAt: string | null;
  status: ActualizacionStatus;
}

/** La versión nueva que espera al Usuario, también mientras se busca otra vez. */
export function versionNueva(status: ActualizacionStatus): VersionNueva | null {
  if (status.name === "checking") return status.known;
  return status.name === "ready" || status.name === "available" ? status : null;
}
