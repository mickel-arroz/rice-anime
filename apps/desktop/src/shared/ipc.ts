import type {
  AnimeEnDispositivo,
  AnimeNuevo,
  Dispositivo,
  FichaElegida,
  FichaRef,
  FichasDeAnime,
  LoginLinkError,
  OrdenDeVistos,
  Sitio,
  SitioId,
  SolicitudKind,
  TandaDeVistosQuery,
  Usuario,
} from "@rice-anime/shared";
import type { ActualizacionesState } from "./actualizaciones.ts";
import type { CarpetaChoice, CarpetaRaiz, DownloadsChange } from "./ajustes.ts";
import type { AnimesNuevosState } from "./animes-nuevos.ts";
import type { AutostartChange } from "./autostart.ts";
import type { BandejaState } from "./bandeja.ts";
import type { DescargaEnCurso, DescargasState, EpisodioRef, FichaPorElegir } from "./descargas.ts";
import type { DispositivosState } from "./dispositivos.ts";
import type { PasoState } from "./emparejador.ts";
import type { AjusteDePetalos } from "./petalos.ts";
import type { RevisionState } from "./revision.ts";
import type { Orden, SeguimientosState } from "./seguimientos.ts";
import type {
  AnimeDetail,
  AnimeEncontrado,
  AnimeVisto,
  PaginaDeBusqueda,
  Pedido,
  SearchOptions,
  SitioReading,
  SitiosState,
} from "./sitios.ts";
import type { UltimosAgregadosState } from "./ultimos-agregados.ts";
import type { Validacion, ValidarTodosState } from "./validar.ts";
import type { TandaLeida, VistosState } from "./vistos.ts";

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
   * `unlinked`: se cerró porque este Dispositivo se desvinculó desde otro.
   */
  | {
      status: "signed-out";
      revocationFailed: boolean;
      loginError: LoginError | null;
      unlinked: boolean;
    };

/**
 * Cómo queda el token en el disco: cifrado por el sistema, con un cifrado débil (Linux sin
 * llavero) o sin guardar, porque el sistema no ofrece cifrado.
 */
export type TokenProtection = "encrypted" | "weak" | "not-stored";

/** Las vistas que abre una notificación. */
export type RequestedView = "viendo" | "descargas";

/** Lo que la ventana puede pedirle al proceso principal. Cada función va por un canal con su nombre. */
export interface DesktopRequests {
  getApiStatus(): Promise<ApiStatus>;
  /** Cambia el tema de la ventana y lo recuerda para la próxima vez que se abra la app. */
  setTheme(theme: Theme): Promise<void>;
  /**
   * Si la ventana está abierta y sin minimizar. Los cambios llegan por `onWindowShownChange`. Hace falta
   * además de `document.visibilityState`, que dice que se ve si arrancó oculta y, a veces, minimizada.
   */
  isWindowShown(): Promise<boolean>;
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
   * Busca Animes en un Sitio, y en ningún otro. Si falta su Verificación anti-bots no termina hasta que
   * el Usuario la pase, a no ser que `whenAsked` diga otra cosa; mientras tanto lo dice `SitiosState`. Una
   * búsqueda nueva cancela la anterior, y otra página de la misma también.
   */
  searchAnimes(
    sitio: SitioId,
    text: string,
    options?: SearchOptions,
  ): Promise<SitioReading<PaginaDeBusqueda>>;
  cancelSearch(): Promise<void>;
  /**
   * Abre el detalle de un Anime: lo guardado y, después, lo que se lee en vivo de su Sitio. Llega
   * por `onAnimeDetailChange`. Abrir otro cancela la lectura del anterior.
   */
  openAnime(ficha: FichaRef, pedido?: Pedido): Promise<void>;
  closeAnime(): Promise<void>;
  /** Los Seguimientos del Usuario. Los cambios llegan por `onSeguimientosChange`. */
  getSeguimientos(): Promise<SeguimientosState>;
  /** Los Últimos agregados. Los cambios llegan por `onUltimosAgregadosChange`. */
  getUltimosAgregados(): Promise<UltimosAgregadosState>;
  /** Los Animes nuevos. Los cambios llegan por `onAnimesNuevosChange`. */
  getAnimesNuevos(): Promise<AnimesNuevosState>;
  /**
   * Descarta un Anime nuevo, o lo deshace, en todos los Dispositivos del Usuario. Devuelve si se pudo guardar;
   * la lista ya cambió.
   */
  setDescartado(anime: AnimeNuevo, isDiscarded: boolean): Promise<boolean>;
  /** Las Descargas de esta PC. Los cambios llegan por `onDescargasChange`. */
  getDescargas(): Promise<DescargasState>;
  /**
   * Hace una Sincronización. Termina cuando ya se sabe qué le toca a esta PC y cómo están los demás
   * Dispositivos, o que no se pudo.
   */
  sync(): Promise<void>;
  /** Los Dispositivos del Usuario. Los cambios llegan por `onDispositivosChange`. */
  getDispositivos(): Promise<DispositivosState>;
  /** Le cambia el nombre a un Dispositivo del Usuario. Devuelve si se pudo guardar. */
  renameDispositivo(id: string, name: string): Promise<boolean>;
  /** Desvincula otro Dispositivo del Usuario. Devuelve si se pudo. */
  unlinkDispositivo(id: string): Promise<boolean>;
  /**
   * Comprueba en el disco los archivos de un Anime y, si aquí se perdió algo, lo completa con lo que
   * registró la API. Lo que cambie llega por `onDescargasChange`.
   */
  checkAnimeDescargas(ficha: FichaRef, title: string): Promise<void>;
  /**
   * Pide a la API "Reintentar", "Volver a descargar" o "Descargar también aquí" un Episodio. Devuelve si
   * se pudo.
   */
  askDescarga(episodio: EpisodioRef, kind: SolicitudKind): Promise<boolean>;
  /** Pide a la API los Episodios sueltos que se eligieron de un Anime. Devuelve si se pudo. */
  askSueltos(ficha: FichaRef, numbers: number[]): Promise<boolean>;
  /** Pide a la API "Descargar los que faltan aquí" de un Anime. Devuelve si se pudo. */
  askFaltan(ficha: FichaRef): Promise<boolean>;
  /**
   * "Validar" un Anime que se sigue: marca como descargados los que ya están en la Carpeta raíz.
   * `isFolderJustChosen`: se acaba de elegir, y por eso ya se están validando todos.
   */
  validarAnime(ficha: FichaRef, isFolderJustChosen?: boolean): Promise<Validacion>;
  /** Cómo va "Validar todos". Los cambios llegan por `onValidarTodosChange`. */
  getValidarTodos(): Promise<ValidarTodosState>;
  /** Valida todos los que se siguen. Si ya está en ello, no empieza otra vez. */
  validarTodos(): Promise<void>;
  /**
   * Qué pasó con cada Episodio de un Anime en los Dispositivos del Usuario, o lo último que se supo si
   * la API no responde. `null` si no se sabe nada.
   */
  getAnimeEnDispositivos(ficha: FichaRef): Promise<AnimeEnDispositivo[] | null>;
  /** Cancela la Descarga en curso, si es la de ese Episodio. No vuelve sola. */
  cancelDescarga(episodio: EpisodioRef): Promise<void>;
  /** Pausa toda la Cola de esta PC, también la que está en curso y lo que llegue después, o la reanuda. */
  setPausaDeTodo(isPaused: boolean): Promise<void>;
  /** Pausa un Episodio de la Cola, o lo reanuda. La Cola sigue con los demás. */
  setPausa(episodio: EpisodioRef, isPaused: boolean): Promise<void>;
  /** Empieza ya con ese Episodio de la Cola, aunque todo esté en pausa. El que estaba en curso vuelve a la Cola. */
  downloadNow(episodio: EpisodioRef): Promise<void>;
  /** Con la cola parada, mira ya si puede seguir. */
  resumeDescargas(): Promise<void>;
  /** La vista que se pidió abrir, pulsando una notificación, o `null`. Solo lo dice una vez. */
  takeViewRequest(): Promise<RequestedView | null>;
  /** El Anime del que se pidió elegir la Ficha, pulsando una notificación, o `null`. Solo lo dice una vez. */
  takeElegirRequest(): Promise<FichaPorElegir | null>;
  /** Vuelve a comprobar la conexión y a cargar los Seguimientos, los Últimos agregados y los Animes nuevos. */
  retryLoading(): Promise<void>;
  /** Sigue un Anime que ya se leyó, desde ese Episodio de inicio. Devuelve si se pudo guardar. */
  followAnime(ficha: FichaRef, startEpisodio: number): Promise<boolean>;
  /** Deja de seguir un Anime. Devuelve si se pudo guardar. */
  unfollowAnime(ficha: FichaRef): Promise<boolean>;
  /** Lo que se sabe de todos los Vistos del Usuario. Los cambios llegan por `onVistosChange`. */
  getVistos(): Promise<VistosState>;
  /** Una tanda de la lista "Vistos". */
  getTandaDeVistos(query: TandaDeVistosQuery): Promise<TandaLeida>;
  /** Marca un Anime como Visto, y lo deja de seguir. Devuelve si se pudo guardar. */
  markVisto(ficha: FichaRef, calificacion: number): Promise<boolean>;
  /** Cambia solo la Calificación de un Visto. Devuelve si se pudo guardar: no, si ya no lo es. */
  rateVisto(ficha: FichaRef, calificacion: number): Promise<boolean>;
  /** "Ya lo terminé": deja de seguir un Visto, sin tocar su Calificación. Devuelve si se pudo guardar: no, si ya no lo es. */
  finishVisto(ficha: FichaRef): Promise<boolean>;
  /** Le quita la marca y la Calificación; si se seguía al marcarlo, se vuelve a seguir. Devuelve si se pudo guardar. */
  removeVisto(ficha: FichaRef): Promise<boolean>;
  /** Qué hay de un Anime en cada Sitio, para el Usuario. `null` si la API no responde. */
  getFichasDeAnime(ficha: FichaRef): Promise<FichasDeAnime | null>;
  /**
   * El Usuario dice cuál es la Ficha de un Anime en un Sitio, o que no hay ninguna. Devuelve cómo queda, o
   * `null` si no se pudo guardar.
   */
  chooseFicha(
    ficha: FichaRef,
    sitio: SitioId,
    elegida: FichaElegida,
  ): Promise<FichasDeAnime | null>;
  /**
   * Busca en un Sitio las Fichas entre las que elegir, aparte de la búsqueda de Inicio. Como ella, espera a
   * que el Usuario pase la verificación si hace falta. Buscar otra vez cancela la anterior.
   */
  searchCandidatas(
    sitio: SitioId,
    text: string,
    pedido?: Pedido,
  ): Promise<SitioReading<AnimeEncontrado[]>>;
  /** Lee una de ellas, y deja de leer la anterior. `null` es que su Sitio no la tiene. */
  readCandidata(ficha: FichaRef, pedido?: Pedido): Promise<SitioReading<AnimeVisto | null>>;
  /** Deja de buscar y de leer candidatas. */
  cancelCandidatas(): Promise<void>;
  /**
   * Pide volver a descargar esos Episodios de un Anime, que salieron de una Ficha que el Usuario quitó.
   * Devuelve si se pudieron pedir todos.
   */
  redownloadQuitadas(ficha: FichaRef, numbers: number[]): Promise<boolean>;
  /** Deja así lo que bajó de una Ficha que quitó de ese Anime: no se le ofrece más. */
  keepQuitadas(ficha: FichaRef): Promise<void>;
  /** Cómo va la lectura de cada Sitio. Los cambios llegan por `onSitiosStateChange`. */
  getSitiosState(): Promise<SitiosState>;
  /** Los Sitios que se usan, por prioridad. Los cambios llegan por `onSitiosActivosChange`. */
  getSitiosActivos(): Promise<readonly Sitio[]>;
  /** Abre la ventana de la Verificación anti-bots de un Sitio, o la trae al frente. */
  openVerification(sitio: SitioId): Promise<void>;
  /** Cómo va la Revisión, o `null` si aún no se sabe. Los cambios llegan por `onRevisionChange`. */
  getRevision(): Promise<RevisionState | null>;
  /** Cómo va el paso de los Animes al Sitio principal. Los cambios llegan por `onPasoChange`. */
  getPaso(): Promise<PasoState>;
  /** El Usuario ya leyó cómo terminó el paso: no se le dice más. */
  dismissPaso(): Promise<void>;
  /**
   * "Revisar ahora". Termina cuando se sabe si empezó, que lo dice `onRevisionChange`. Devuelve si la API
   * respondió.
   */
  reviseNow(): Promise<boolean>;
  /**
   * La Carpeta raíz, recién comprobada en el disco, o `null` si no se ha elegido. Los cambios llegan
   * por `onCarpetaRaizChange`.
   */
  getCarpetaRaiz(): Promise<CarpetaRaiz | null>;
  /** Solo cuál es, sin mirar el disco. */
  getCarpetaRaizPath(): Promise<string | null>;
  /** Abre el selector de carpetas del sistema para elegir la Carpeta raíz. */
  chooseCarpetaRaiz(): Promise<CarpetaChoice>;
  /** Abre la Carpeta raíz. Devuelve si se pudo: no, si falta elegirla o tiene algún problema. */
  openCarpetaRaiz(): Promise<boolean>;
  /** Activa o desactiva "Esta PC descarga episodios". El cambio llega por `onSessionChange`. */
  setDownloads(enabled: boolean): Promise<DownloadsChange>;
  /** Si el escritorio muestra iconos de bandeja, preguntado ahora. */
  getBandeja(): Promise<BandejaState>;
  /** El Usuario ya leyó que no los muestra: no se le dice más. */
  dismissBandejaNotice(): Promise<void>;
  /** Si la app arranca al iniciar sesión en la computadora, preguntado ahora al sistema. */
  getAutostart(): Promise<boolean>;
  /** Activa o desactiva "Iniciar con el sistema". */
  setAutostart(enabled: boolean): Promise<AutostartChange>;
  /** Si este Dispositivo avisa de los Animes nuevos con una notificación. */
  getAvisosDeAnimesNuevos(): Promise<boolean>;
  /** Activa o desactiva "Avisar de Animes nuevos". */
  setAvisosDeAnimesNuevos(enabled: boolean): Promise<void>;
  /** Cómo se ordena "Estoy viendo" en esta PC. */
  getOrden(): Promise<Orden>;
  setOrden(orden: Orden): Promise<void>;
  /** Cómo se ordena "Vistos" en esta PC. */
  getOrdenDeVistos(): Promise<OrdenDeVistos>;
  setOrdenDeVistos(orden: OrdenDeVistos): Promise<void>;
  /** Cómo son los pétalos del fondo en esta PC. */
  getPetalos(): Promise<AjusteDePetalos>;
  setPetalos(petalos: AjusteDePetalos): Promise<void>;
  /** La versión de la app, y si hay otra. Los cambios llegan por `onActualizacionesChange`. */
  getActualizaciones(): Promise<ActualizacionesState>;
  /** Busca una versión nueva y, si esta copia se actualiza sola, la baja. */
  checkActualizaciones(): Promise<void>;
  /** Cierra la app en orden, instala la versión que ya bajó y la vuelve a abrir. */
  restartToUpdate(): Promise<void>;
  /** Abre en el navegador la página de descarga. Siempre la misma: la ventana no elige dirección. */
  openReleasePage(): Promise<void>;
  /** Abre en el navegador la página de una Ficha en su Sitio, o la de ese Episodio suyo. */
  openEnSitio(ficha: FichaRef, number: number | null): Promise<void>;
  /** Abre la carpeta de un Episodio que bajó, con su video seleccionado. Si ya no está, solo la carpeta. */
  showVideo(episodio: EpisodioRef): Promise<void>;
}

/** Lo que el proceso principal le avisa a la ventana, cada vez que cambia. Va por un canal con su nombre. */
export interface DesktopEvents {
  onWindowShownChange: boolean;
  onSessionChange: SessionState;
  onSitiosStateChange: SitiosState;
  onSitiosActivosChange: readonly Sitio[];
  /** El detalle abierto. */
  onAnimeDetailChange: AnimeDetail;
  onSeguimientosChange: SeguimientosState;
  onVistosChange: VistosState;
  onUltimosAgregadosChange: UltimosAgregadosState;
  onAnimesNuevosChange: AnimesNuevosState;
  onDescargasChange: DescargasState;
  onDispositivosChange: DispositivosState;
  /** Cuánto lleva la que está bajando. Va aparte de lo demás porque llega dos veces por segundo. */
  onDescargaProgress: DescargaEnCurso;
  /** Hay un `takeViewRequest`. */
  onViewRequested: undefined;
  /** Hay un `takeElegirRequest`. */
  onElegirRequested: undefined;
  onRevisionChange: RevisionState | null;
  onPasoChange: PasoState;
  onCarpetaRaizChange: CarpetaRaiz | null;
  onValidarTodosChange: ValidarTodosState;
  onActualizacionesChange: ActualizacionesState;
}

/** Escucha un aviso. Devuelve la función para dejar de escuchar. */
export type Subscribe<State> = (listener: (state: State) => void) => () => void;

/** Todo lo que la ventana ve del proceso principal, como `window.riceAnime`. */
export type DesktopApi = DesktopRequests & {
  [Name in keyof DesktopEvents]: Subscribe<DesktopEvents[Name]>;
};
