import type { Dispositivo, LoginLinkError, Usuario } from "@rice-anime/shared";

export type ApiStatus = "ok" | "unavailable";
export type Theme = "light" | "dark";

/** Por qué no se pudo iniciar sesión. */
export type LoginError =
  | LoginLinkError
  /** Llegó la respuesta de un login que ya no está en curso; por ejemplo, la app se cerró. */
  | "stale"
  /** El código de un solo uso expiró o ya se usó. */
  | "expired"
  /** La API no respondió al canjear el código. */
  | "unreachable"
  /** El sistema no pudo abrir el navegador. */
  | "no_browser"
  /** El sistema solo entrega los enlaces `rice-anime://` a una app instalada, y esta no lo está. */
  | "links_unsupported";

export type SessionState =
  /** Hay un token guardado y se está comprobando con la API. */
  | { status: "loading" }
  /** El navegador está abierto y se espera a que el Usuario termine ahí el login. */
  | { status: "signing-in" }
  /** `offline`: la API dejó de responder con la app abierta; se vuelve a intentar sola. */
  | { status: "signed-in"; usuario: Usuario; dispositivo: Dispositivo; offline?: boolean }
  /** Hay un token guardado, pero la API no respondió; se puede reintentar. */
  | { status: "unreachable" }
  /** `revocationFailed`: se cerró en este Dispositivo, pero la API aún no ha podido revocarla. */
  | { status: "signed-out"; revocationFailed?: boolean; loginError?: LoginError };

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
  /** Abre el login en el navegador del sistema. Repetirlo vuelve a abrir el mismo intento. */
  signIn(): Promise<void>;
  /** Deja de esperar al navegador. */
  cancelSignIn(): Promise<void>;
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

/**
 * Canal de IPC de cada función. El proceso principal atiende todos los de esta tabla; el preload
 * escribe a mano cada función que expone, para que se vea en un solo sitio qué alcanza la ventana.
 */
export const ipcChannels = {
  getApiStatus: "api:get-status",
  setTheme: "theme:set",
  getSession: "session:get",
  retrySession: "session:retry",
  signIn: "session:sign-in",
  cancelSignIn: "session:cancel-sign-in",
  signOut: "session:sign-out",
  getPhoto: "session:get-photo",
  getTokenProtection: "session:get-token-protection",
} as const satisfies Record<keyof DesktopRequests, string>;

export const sessionChangedChannel = "session:changed";
