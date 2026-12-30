import {
  currentDispositivoPath,
  currentDownloadsPath,
  currentSessionPath,
  currentUsuarioPath,
  type DesktopTokenRequest,
  type DispositivoRegistration,
  type DownloadsRequest,
  desktopTokenPath,
  desktopTokenResponse,
  dispositivoIdHeader,
  dispositivoRegistrado,
  dispositivo as dispositivoSchema,
  dispositivoUnlinked,
  sessionSecondTryMs,
  usuario as usuarioSchema,
} from "@rice-anime/shared";
import type { LoginError, SessionState } from "../shared/ipc.ts";
import { type ApiClient, json, readJson } from "./api-client.ts";
import { createLoginAttempt, type LoginAttempt, parseLoginLink } from "./login-attempt.ts";
import { createSavedSessions } from "./saved-sessions.ts";
import { sleep } from "./sleep.ts";
import type { SecretFile } from "./token-storage.ts";

/** Esta instalación de la app. */
export interface LocalDispositivo extends DispositivoRegistration {
  /** El id del Dispositivo de ese Usuario: el mismo en cada apertura de la app y con cada sesión. */
  id(usuarioId: string): Promise<string>;
  /** Ese Usuario desvinculó ese id: si es el que tiene ahora, se lo cambia por uno nuevo. */
  discard(usuarioId: string, id: string): void;
}

interface SessionOptions {
  /** Archivo cifrado con el token y las sesiones cerradas por revocar. */
  file: SecretFile;
  api: Pick<ApiClient, "request" | "urlFor">;
  /** Abre una URL en el navegador del sistema. */
  openBrowser: (url: string) => Promise<void>;
  /** Si el navegador puede volver a esta app con un enlace `rice-anime://`. */
  canReceiveLinks: boolean;
  dispositivo: LocalDispositivo;
  onChange: (state: SessionState) => void;
  /** Los Sitios activos que mandó la API, sin comprobar. Llega antes que el cambio de la sesión. */
  onSitiosActivos?: ((data: unknown) => void) | undefined;
  /** Lo que espera una comprobación que falló antes de su segundo intento. */
  secondTryMs?: number;
  /** Se entera de cuándo se pierde la conexión con la API, y por qué error, y de cuándo deja de estar perdida. */
  cortes?: { began(error: unknown): void; ended(): void };
}

/** Una comprobación en marcha, con su segundo intento si hace falta. */
interface Checking {
  token: string | null;
  /** Lo que se veía al empezar. Si cambia, lo nuevo manda. */
  before: SessionState | undefined;
  /** Ya no hace falta un segundo intento. */
  ending: AbortController;
  done: Promise<void>;
}

type SignedOut = Extract<SessionState, { status: "signed-out" }>;
export type SignedInSession = Extract<SessionState, { status: "signed-in" }>;

export type Session = ReturnType<typeof createSession>;

const signedOut = (reason: Partial<Omit<SignedOut, "status">> = {}): SignedOut => ({
  status: "signed-out",
  revocationFailed: false,
  loginError: null,
  unlinked: false,
  ...reason,
});

/** ¿La API dice que este Dispositivo se desvinculó? */
async function isUnlinked(response: Response) {
  if (response.status !== 401) return false;
  const body = await response
    .clone()
    .json()
    .catch(() => null);
  return dispositivoUnlinked.safeParse(body).success;
}

/** La sesión del Usuario en este Dispositivo. Es la única que conoce el token. */
export function createSession({
  file,
  api,
  openBrowser,
  canReceiveLinks,
  dispositivo,
  onChange,
  onSitiosActivos,
  secondTryMs = sessionSecondTryMs,
  cortes,
}: SessionOptions) {
  const saved = createSavedSessions(file);
  let state: SessionState | undefined;
  /** El login que se espera del navegador. */
  let attempt: LoginAttempt | undefined;
  /** De quién es un token, desde que la API lo dice: el id del Dispositivo depende de su Usuario. */
  let owner: { token: string; usuarioId: string } | undefined;
  /** La única en marcha con la sesión actual. */
  let checking: Checking | undefined;
  let isStopped = false;
  /** Hay un corte abierto. Aparte del estado, que al reintentar pasa por la carga. */
  let isCut = false;

  const setState = (next: SessionState) => {
    state = next;
    const isBack = next.status === "signed-in" && !next.offline;
    if (isCut && (isBack || next.status === "signed-out")) {
      isCut = false;
      cortes?.ended();
    }
    onChange(next);
  };

  /** Guarda otra sesión, o ninguna. La comprobación de la anterior ya no lo intenta otra vez. */
  function saveSession(change: Parameters<typeof saved.set>[0]) {
    checking?.ending.abort();
    return saved.set(change);
  }

  /** Petición a la API con ese token y, si se sabe, el id del Dispositivo. */
  function send(token: string, path: string, init?: RequestInit, dispositivoId?: string) {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${token}`);
    if (dispositivoId) headers.set(dispositivoIdHeader, dispositivoId);
    return api.request(path, { ...init, headers });
  }

  /**
   * Petición a la API con la sesión actual y, desde que se sabe de quién es, el id de su Dispositivo. Un 401 cierra la sesión. Si es
   * porque se desvinculó, antes descarta el id y prueba con uno nuevo: la API lo acepta solo si se
   * acaba de iniciar sesión, y entonces es un Dispositivo nuevo.
   */
  async function request(path: string, init?: RequestInit) {
    await saved.load();
    const { token } = saved;
    if (token === null) throw new Error("No hay sesión");

    const usuarioId = owner?.token === token ? owner.usuarioId : undefined;
    const id = usuarioId && (await dispositivo.id(usuarioId));
    let response = await send(token, path, init, id);
    let unlinked = await isUnlinked(response);
    // Un 401 atrasado, de antes de volver a entrar, no descarta nada: el id ya es otro.
    if (unlinked && usuarioId && id && saved.token === token) {
      dispositivo.discard(usuarioId, id);
      response = await send(token, path, init, await dispositivo.id(usuarioId));
      unlinked = await isUnlinked(response);
    }
    // El token pudo cambiar durante la espera: un 401 atrasado no cierra la sesión nueva.
    if (response.status === 401 && saved.token === token) {
      const written = saveSession({ token: null });
      setState(signedOut({ unlinked }));
      // Si el disco falla, ese token ya no sirve de todos modos.
      await written.catch(() => {});
    }
    return response;
  }

  /** Registra este Dispositivo, o actualiza sus datos y su última vez visto. Trae los Sitios activos. */
  async function register() {
    const { name, os } = dispositivo;
    const body: DispositivoRegistration = { name, os };
    const response = await request(currentDispositivoPath, json("PUT", body));
    const { sitiosActivos, ...registrado } = await readJson(response, dispositivoRegistrado);
    onSitiosActivos?.(sitiosActivos);
    return registrado;
  }

  /** Pregunta a la API de quién es la sesión. */
  async function identify() {
    const { token } = saved;
    const usuario = await readJson(await request(currentUsuarioPath), usuarioSchema);
    if (token === null || saved.token !== token) throw new Error("La sesión cambió");
    owner = { token, usuarioId: usuario.id };
    return usuario;
  }

  /** Pregunta a la API por la sesión. Rechaza si no se pudo. */
  async function ask(shown?: SignedInSession): Promise<SignedInSession> {
    const usuario = shown?.usuario ?? (await identify());
    return { status: "signed-in", usuario, dispositivo: await register(), offline: false };
  }

  /**
   * Comprueba la sesión con la API. Con el inicio a la vista (`shown`), conserva el Usuario y gasta
   * una sola petición. Un fallo suelto no se nota: solo con dos seguidos se da por perdida la conexión. Si ya
   * hay una comprobación en marcha, espera a esa.
   */
  function check(shown?: SignedInSession) {
    const { token } = saved;
    if (checking?.token === token) return checking.done;
    const ending = new AbortController();
    const own: Checking = { token, before: state, ending, done: Promise.resolve() };
    // Si algo cambió durante la espera, también por un 401, ese estado es más nuevo.
    const isCurrent = () => !isStopped && saved.token === token && state === own.before;

    async function run() {
      let next: SessionState;
      let failure: { error: unknown } | undefined;
      try {
        next = await ask(shown);
      } catch {
        if (!isCurrent()) return;
        await sleep(secondTryMs, ending.signal);
        if (!isCurrent()) return;
        next = await ask(shown).catch((error: unknown) => {
          failure = { error };
          return shown ? { ...shown, offline: true } : { status: "unreachable" };
        });
      }
      if (!isCurrent()) return;
      if (failure && !isCut) {
        isCut = true;
        cortes?.began(failure.error);
      }
      setState(next);
    }

    own.done = run().finally(() => {
      if (checking === own) checking = undefined;
    });
    checking = own;
    return own.done;
  }

  /** Como `check`, pero mostrando la carga. */
  async function load() {
    setState({ status: "loading" });
    // La que ya estaba en marcha sigue valiendo: la carga no es algo más nuevo que ella.
    if (checking?.token === saved.token) checking.before = state;
    await check();
  }

  /** Responde sin esperar a la API: si hay un token por comprobar, avisa por `onChange`. */
  async function getState(): Promise<SessionState> {
    await saved.load();
    if (!state) {
      revokeClosed();
      if (saved.token === null) setState(signedOut());
      else load();
    }
    return state ?? { status: "loading" };
  }

  /** Pide a la API que revoque una sesión cerrada. Hasta que lo confirme, queda pendiente. */
  async function revoke(token: string) {
    try {
      const response = await send(token, currentSessionPath, { method: "DELETE" });
      // Con 401 la sesión ya no existía.
      if (!response.ok && response.status !== 401) return;
      await saved.set({ closed: saved.closed.filter((closed) => closed !== token) });
    } catch {
      // Sin conexión, o falló el disco: se vuelve a intentar en `revokeClosed`.
    }
  }

  /** Revoca las sesiones cerradas sin conexión. */
  async function revokeClosed() {
    // Si el disco falló al cerrar sesión, el token cerrado puede seguir en él.
    await saved.sync().catch(() => {});
    await Promise.all(saved.closed.map(revoke));
    if (saved.closed.length === 0 && state?.status === "signed-out" && state.revocationFailed) {
      setState({ ...state, revocationFailed: false });
    }
  }

  /** Empieza a usar el token de una sesión recién creada y lo guarda. */
  async function start(token: string) {
    await saved.load();
    if (saved.closed.includes(token)) return;
    try {
      await saveSession({ token });
    } catch (error) {
      await saveSession({ token: null }).catch(() => {});
      throw error;
    }
    await load();
    revokeClosed();
  }

  /**
   * Comprueba en silencio, con la app abierta, que la sesión siga viva, y revoca lo pendiente. No
   * pasa por la carga.
   */
  async function refresh() {
    await revokeClosed();
    // Mientras se cierra la sesión, el inicio sigue a la vista sin token.
    if (saved.token === null) return;
    if (state?.status === "signed-in") await check(state);
    else if (state?.status === "unreachable") await check();
  }

  /**
   * Como `refresh`, pero con lo que pasa ahora: si ya había una comprobación en marcha y va bien, la repite. La conexión pudo irse
   * después de que la API le respondiera.
   */
  async function refreshNow() {
    const wasChecking = checking !== undefined;
    await refresh();
    if (wasChecking && state?.status === "signed-in" && !state.offline) await refresh();
  }

  const failLogin = (loginError: LoginError) => setState(signedOut({ loginError }));

  /** Canjea el código de un solo uso por el token de una sesión nueva, y entra con él. */
  async function finishLogin(code: string, verifier: string) {
    const body: DesktopTokenRequest = { code, code_verifier: verifier };
    let response: Response;
    try {
      response = await api.request(desktopTokenPath, json("POST", body));
    } catch {
      return failLogin("unreachable");
    }
    if (response.status === 400) return failLogin("expired");
    if (!response.ok) return failLogin("unreachable");
    try {
      await start(desktopTokenResponse.parse(await response.json()).token);
    } catch {
      // Respuesta inesperada, o no se pudo guardar el token.
      failLogin("failed");
    }
  }

  return {
    request,
    getState,
    start,

    refresh,
    refreshNow,

    /** Se cierra la app: no deja ningún intento esperando. */
    stop() {
      isStopped = true;
      checking?.ending.abort();
    },

    /** Activa o desactiva "Esta PC descarga episodios". Devuelve si se pudo guardar. */
    async setDownloads(enabled: boolean) {
      const { token } = saved;
      const body: DownloadsRequest = { enabled };
      try {
        const response = await request(currentDownloadsPath, json("PUT", body));
        const updated = await readJson(response, dispositivoSchema);
        if (saved.token === token && state?.status === "signed-in") {
          setState({ ...state, dispositivo: updated });
        }
        return true;
      } catch (error) {
        console.error("No se pudo cambiar si esta PC descarga:", error);
        // Puede que ya no haya conexión, o que el cambio sí se guardara.
        refreshNow().catch(() => {});
        return false;
      }
    },

    /** Si la API dejó algo sin responder y conviene volver a probar pronto. */
    needsRetry: () =>
      saved.closed.length > 0 ||
      state?.status === "unreachable" ||
      (state?.status === "signed-in" && state.offline),

    /**
     * Abre el login en el navegador. Si ya se esperaba uno, abre el mismo: así sirve cualquiera de
     * las pestañas que el Usuario termine.
     */
    async signIn() {
      await saved.load();
      if (saved.token !== null) return;
      // Sin un enlace de vuelta, la app se quedaría esperando para siempre.
      if (!canReceiveLinks) return failLogin("links_unsupported");
      attempt ??= createLoginAttempt();
      const { path } = attempt;
      setState({ status: "signing-in" });
      try {
        await openBrowser(api.urlFor(path));
      } catch {
        attempt = undefined;
        failLogin("no_browser");
      }
    },

    async cancelSignIn() {
      if (!attempt) return;
      attempt = undefined;
      setState(signedOut());
    },

    /** Recibe un enlace `rice-anime://`. Solo cuenta si responde al login en curso. */
    async receiveLink(link: string) {
      const answer = parseLoginLink(link);
      if (!answer) return;
      if (!attempt) {
        if ((await getState()).status === "signed-out") failLogin("stale");
        return;
      }
      if (answer.state !== attempt.state) return;

      const { verifier } = attempt;
      attempt = undefined;
      if ("error" in answer) return failLogin(answer.error);
      setState({ status: "loading" });
      await finishLogin(answer.code, verifier);
    },

    /** Vuelve a comprobar la sesión guardada, por ejemplo después de un fallo de conexión. */
    async retry() {
      await saved.load();
      if (saved.token !== null) await load();
    },

    /**
     * Revoca la sesión en la API y deja este Dispositivo sin ella, aunque la API falle: quien
     * cierra sesión espera dejar la computadora sin acceso. En ese caso se revoca más tarde.
     */
    async signOut() {
      await saved.load();
      const { token } = saved;
      if (token === null) return;
      // Pasa a cerrada antes de avisar a la API, por si la app se cierra a mitad.
      await saveSession({ token: null, closed: [...saved.closed, token] }).catch(() => {});
      await revoke(token);
      setState(signedOut({ revocationFailed: saved.closed.includes(token) }));
    },
  };
}
