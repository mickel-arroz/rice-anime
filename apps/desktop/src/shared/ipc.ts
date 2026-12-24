import type { Dispositivo, LoginLinkError, SolicitudKind, Usuario } from "@rice-anime/shared";
import type { CarpetaChoice, CarpetaRaiz, DownloadsChange } from "./ajustes.ts";
import type { DescargasState, Terminada } from "./descargas.ts";
import type { AnimeDetail, AnimeEncontrado, JkanimeReading, JkanimeState } from "./jkanime.ts";
import type { RevisionState } from "./revision.ts";
import type { SeguimientosState } from "./seguimientos.ts";
import type { UltimosAgregadosState } from "./ultimos-agregados.ts";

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
  | { status: "signed-in"; usuario: Usuario; dispositivo: Dispositivo; offline: boolean }
  /** Hay un token guardado, pero la API no respondió; se puede reintentar. */
  | { status: "unreachable" }
  /**
   * `revocationFailed`: se cerró en este Dispositivo, pero la API aún no ha podido revocarla.
   * `loginError`: por qué falló el último intento de iniciar sesión.
   */
  | { status: "signed-out"; revocationFailed: boolean; loginError: LoginError | null };

/**
 * Cómo queda el token en el disco: cifrado por el sistema, con un cifrado débil (Linux sin
 * llavero) o sin guardar, porque el sistema no ofrece cifrado.
 */
export type TokenProtection = "encrypted" | "weak" | "not-stored";

/** Lo que la ventana puede pedirle al proceso principal. Cada función va por un canal con su nombre. */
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
  /**
   * Busca Animes en jkanime. Si falta la Verificación anti-bots no termina hasta que el Usuario la
   * pase; mientras tanto lo dice `JkanimeState`. Una búsqueda nueva cancela la anterior.
   */
  searchAnimes(text: string): Promise<JkanimeReading<AnimeEncontrado[]>>;
  cancelSearch(): Promise<void>;
  /**
   * Abre el detalle de un Anime: lo guardado y, después, lo que se lee en vivo de jkanime. Llega
   * por `onAnimeDetailChange`. Abrir otro cancela la lectura del anterior.
   */
  openAnime(slug: string): Promise<void>;
  closeAnime(): Promise<void>;
  /** Los Seguimientos del Usuario. Los cambios llegan por `onSeguimientosChange`. */
  getSeguimientos(): Promise<SeguimientosState>;
  /** Los Últimos agregados. Los cambios llegan por `onUltimosAgregadosChange`. */
  getUltimosAgregados(): Promise<UltimosAgregadosState>;
  /** Las Descargas de esta PC. Los cambios llegan por `onDescargasChange`. */
  getDescargas(): Promise<DescargasState>;
  /** Hace una Sincronización. Termina cuando ya se sabe qué le toca a esta PC, o que no se pudo. */
  syncDescargas(): Promise<void>;
  /**
   * Todo lo que terminó de un Anime en esta PC, con sus archivos recién comprobados en el disco.
   * Cambia con `DescargasState.version`.
   */
  getAnimeDescargas(slug: string, title: string): Promise<Terminada[]>;
  /** Pide a la API "Reintentar" o "Volver a descargar" un Episodio. Devuelve si se pudo. */
  askDescarga(slug: string, number: number, kind: SolicitudKind): Promise<boolean>;
  /** Cancela la Descarga en curso, si es la de ese Episodio. No vuelve sola. */
  cancelDescarga(slug: string, number: number): Promise<void>;
  /** Con la cola parada, mira ya si puede seguir. */
  resumeDescargas(): Promise<void>;
  /** Si se pidió abrir Descargas, pulsando una notificación. Solo lo dice una vez. */
  takeDescargasRequest(): Promise<boolean>;
  /** Vuelve a comprobar la conexión y a cargar los Seguimientos y los Últimos agregados. */
  retryLoading(): Promise<void>;
  /** Sigue un Anime que ya se leyó, desde ese Episodio de inicio. Devuelve si se pudo guardar. */
  followAnime(slug: string, startEpisodio: number): Promise<boolean>;
  /** Deja de seguir un Anime. Devuelve si se pudo guardar. */
  unfollowAnime(slug: string): Promise<boolean>;
  /** Estado actual de la lectura de jkanime. Los cambios llegan por `onJkanimeStateChange`. */
  getJkanimeState(): Promise<JkanimeState>;
  /** Abre la ventana de la Verificación anti-bots, o la trae al frente. */
  openVerification(): Promise<void>;
  /** Cómo va la Revisión, o `null` si aún no se sabe. Los cambios llegan por `onRevisionChange`. */
  getRevision(): Promise<RevisionState | null>;
  /**
   * La Carpeta raíz, recién comprobada en el disco, o `null` si no se ha elegido. Los cambios llegan
   * por `onCarpetaRaizChange`.
   */
  getCarpetaRaiz(): Promise<CarpetaRaiz | null>;
  /** Abre el selector de carpetas del sistema para elegir la Carpeta raíz. */
  chooseCarpetaRaiz(): Promise<CarpetaChoice>;
  /** Activa o desactiva "Esta PC descarga episodios". El cambio llega por `onSessionChange`. */
  setDownloads(enabled: boolean): Promise<DownloadsChange>;
}

/** Todo lo que la ventana ve del proceso principal, como `window.riceAnime`. */
export interface DesktopApi extends DesktopRequests {
  /** Avisa cada cambio de la sesión. Devuelve la función para dejar de escuchar. */
  onSessionChange(listener: (state: SessionState) => void): () => void;
  /** Avisa cada cambio de la lectura de jkanime. Devuelve la función para dejar de escuchar. */
  onJkanimeStateChange(listener: (state: JkanimeState) => void): () => void;
  /** Avisa cada cambio del detalle abierto. Devuelve la función para dejar de escuchar. */
  onAnimeDetailChange(listener: (detail: AnimeDetail) => void): () => void;
  /** Avisa cada cambio de los Seguimientos. Devuelve la función para dejar de escuchar. */
  onSeguimientosChange(listener: (state: SeguimientosState) => void): () => void;
  /** Avisa cada cambio de los Últimos agregados. Devuelve la función para dejar de escuchar. */
  onUltimosAgregadosChange(listener: (state: UltimosAgregadosState) => void): () => void;
  /** Avisa cada cambio de las Descargas. Devuelve la función para dejar de escuchar. */
  onDescargasChange(listener: (state: DescargasState) => void): () => void;
  /** Avisa que hay un `takeDescargasRequest`. Devuelve la función para dejar de escuchar. */
  onDescargasRequested(listener: () => void): () => void;
  /** Avisa cada cambio de la Revisión. Devuelve la función para dejar de escuchar. */
  onRevisionChange(listener: (state: RevisionState | null) => void): () => void;
  /** Avisa cada cambio de la Carpeta raíz. Devuelve la función para dejar de escuchar. */
  onCarpetaRaizChange(listener: (carpeta: CarpetaRaiz | null) => void): () => void;
}

export const sessionChangedChannel = "session:changed";
export const jkanimeChangedChannel = "jkanime:changed";
export const animeDetailChangedChannel = "anime-detail:changed";
export const seguimientosChangedChannel = "seguimientos:changed";
export const ultimosAgregadosChangedChannel = "ultimos-agregados:changed";
export const descargasChangedChannel = "descargas:changed";
export const descargasRequestedChannel = "descargas:requested";
export const revisionChangedChannel = "revision:changed";
export const carpetaRaizChangedChannel = "carpeta-raiz:changed";
