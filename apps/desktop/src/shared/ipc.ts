import type { Dispositivo, Usuario } from "@rice-anime/shared";

export type ApiStatus = "ok" | "unavailable";
export type Theme = "light" | "dark";

export type SessionState =
  /** Hay un token guardado y se está comprobando con la API. */
  | { status: "loading" }
  | { status: "signed-in"; usuario: Usuario; dispositivo: Dispositivo }
  /** Hay un token guardado, pero la API no respondió; se puede reintentar. */
  | { status: "unreachable" }
  /** `revocationFailed`: se cerró en este Dispositivo, pero la API no pudo revocarla. */
  | { status: "signed-out"; revocationFailed?: boolean };

/**
 * Cómo queda el token en el disco: cifrado por el sistema, con un cifrado débil (Linux sin
 * llavero) o sin guardar, porque el sistema no ofrece cifrado.
 */
export type TokenProtection = "encrypted" | "weak" | "not-stored";

/** Lo que la ventana puede pedirle al proceso principal. */
export interface DesktopRequests {
  getApiStatus(): Promise<ApiStatus>;
  /** Cambia el tema de la ventana y lo recuerda para la próxima vez que se abra la app. */
  setTheme(theme: Theme): Promise<void>;
  /** Estado actual de la sesión. Los cambios posteriores llegan por `onSessionChange`. */
  getSession(): Promise<SessionState>;
  /** Vuelve a comprobar con la API la sesión guardada. */
  retrySession(): Promise<void>;
  signOut(): Promise<void>;
  /** Foto del Usuario con sesión, como URL `data:`; `null` si no tiene o no se pudo bajar. */
  getPhoto(): Promise<string | null>;
  getTokenProtection(): Promise<TokenProtection>;
}

/** Todo lo que la ventana ve del proceso principal, como `window.riceAnime`. */
export interface DesktopApi extends DesktopRequests {
  /** Avisa cada cambio de la sesión. Devuelve la función para dejar de escuchar. */
  onSessionChange(listener: (state: SessionState) => void): () => void;
}

/** Canal de IPC de cada función. Preload y proceso principal se arman a partir de esta tabla. */
export const ipcChannels = {
  getApiStatus: "api:get-status",
  setTheme: "theme:set",
  getSession: "session:get",
  retrySession: "session:retry",
  signOut: "session:sign-out",
  getPhoto: "session:get-photo",
  getTokenProtection: "session:get-token-protection",
} as const satisfies Record<keyof DesktopRequests, string>;

export const sessionChangedChannel = "session:changed";
