import {
  currentDispositivoPath,
  currentSessionPath,
  currentUsuarioPath,
  type DesktopTokenRequest,
  type DispositivoRegistration,
  desktopTokenPath,
  desktopTokenResponse,
  dispositivoIdHeader,
  dispositivo as dispositivoSchema,
  usuario,
} from "@rice-anime/shared";
import type { LoginError, SessionState } from "../shared/ipc.ts";
import type { ApiClient } from "./api-client.ts";
import { createLoginAttempt, type LoginAttempt, parseLoginLink } from "./login-attempt.ts";
import { createSavedSessions } from "./saved-sessions.ts";
import type { SecretFile } from "./token-storage.ts";

/** Esta instalación de la app. */
export interface LocalDispositivo extends DispositivoRegistration {
  /** El mismo id en cada apertura de la app, con cualquier sesión. */
  id(): Promise<string>;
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
}

type SignedIn = Extract<SessionState, { status: "signed-in" }>;

export type Session = ReturnType<typeof createSession>;

/** La sesión del Usuario en este Dispositivo. Es la única que conoce el token. */
export function createSession({
  file,
  api,
  openBrowser,
  canReceiveLinks,
  dispositivo,
  onChange,
}: SessionOptions) {
  const saved = createSavedSessions(file);
  let state: SessionState | undefined;
  /** El login que se espera del navegador. */
  let attempt: LoginAttempt | undefined;

  const setState = (next: SessionState) => {
    state = next;
    onChange(next);
  };

  /** Petición a la API con ese token y el id del Dispositivo. */
  async function send(token: string, path: string, init?: RequestInit) {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${token}`);
    headers.set(dispositivoIdHeader, await dispositivo.id());
    return api.request(path, { ...init, headers });
  }

  /** Petición a la API con la sesión actual y el id del Dispositivo. Un 401 cierra la sesión. */
  async function request(path: string, init?: RequestInit) {
    await saved.load();
    const { token } = saved;
    if (token === null) throw new Error("No hay sesión");

    const response = await send(token, path, init);
    // El token pudo cambiar durante la espera: un 401 atrasado no cierra la sesión nueva.
    if (response.status === 401 && saved.token === token) {
      const written = saved.set({ token: null });
      setState({ status: "signed-out" });
      // Si el disco falla, ese token ya no sirve de todos modos.
      await written.catch(() => {});
    }
    return response;
  }

  /** Pregunta a la API de quién es la sesión guardada y registra este Dispositivo. */
  async function check() {
    const { token } = saved;
    setState({ status: "loading" });
    const next = await activate();
    // Si la sesión cambió durante la espera, ya se avisó un estado más nuevo.
    if (next && saved.token === token) setState(next);
  }

  /** Registra este Dispositivo, o actualiza sus datos y su última vez visto. */
  async function register() {
    const { name, os } = dispositivo;
    return request(currentDispositivoPath, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, os } satisfies DispositivoRegistration),
    });
  }

  /** `undefined` si la API respondió 401: `request` ya cerró la sesión. */
  async function activate(): Promise<SessionState | undefined> {
    try {
      const responses = await Promise.all([request(currentUsuarioPath), register()]);
      if (responses.some((response) => response.status === 401)) return undefined;
      if (responses.some((response) => !response.ok)) return { status: "unreachable" };
      const [me, registered] = responses;
      return {
        status: "signed-in",
        usuario: usuario.parse(await me.json()),
        dispositivo: dispositivoSchema.parse(await registered.json()),
      };
    } catch {
      return { status: "unreachable" };
    }
  }

  /** Como `activate`, con el Usuario ya conocido: gasta una sola petición. */
  async function reactivate(current: SignedIn): Promise<SessionState | undefined> {
    try {
      const response = await register();
      if (response.status === 401) return undefined;
      if (!response.ok) return { ...current, offline: true };
      const { offline: _, ...rest } = current;
      return { ...rest, dispositivo: dispositivoSchema.parse(await response.json()) };
    } catch {
      return { ...current, offline: true };
    }
  }

  /** Responde sin esperar a la API: si hay un token por comprobar, avisa por `onChange`. */
  async function getState(): Promise<SessionState> {
    await saved.load();
    if (!state) {
      revokeClosed();
      if (saved.token === null) setState({ status: "signed-out" });
      else check();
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

  /** Revoca las sesiones cerradas sin conexión. Devuelve si ya no queda ninguna pendiente. */
  async function revokeClosed() {
    // Si el disco falló al cerrar sesión, el token cerrado puede seguir en él.
    await saved.sync().catch(() => {});
    await Promise.all(saved.closed.map(revoke));
    const done = saved.closed.length === 0;
    if (done && state?.status === "signed-out" && state.revocationFailed) {
      const { revocationFailed: _, ...rest } = state;
      setState(rest);
    }
    return done;
  }

  /** Empieza a usar el token de una sesión recién creada y lo guarda. */
  async function start(token: string) {
    await saved.load();
    if (saved.closed.includes(token)) return;
    try {
      await saved.set({ token });
    } catch (error) {
      await saved.set({ token: null }).catch(() => {});
      throw error;
    }
    await check();
    revokeClosed();
  }

  const failLogin = (loginError: LoginError) => setState({ status: "signed-out", loginError });

  /** Canjea el código de un solo uso por el token de una sesión nueva, y entra con él. */
  async function finishLogin(code: string, verifier: string) {
    const body: DesktopTokenRequest = { code, code_verifier: verifier };
    let response: Response;
    try {
      response = await api.request(desktopTokenPath, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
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

    /**
     * Comprueba en silencio, con la app abierta, que la sesión siga viva, y revoca lo pendiente.
     * No pasa por la carga. Devuelve si la API respondió a todo.
     */
    async refresh() {
      const revoked = await revokeClosed();
      const current = state;
      if (current?.status !== "signed-in" && current?.status !== "unreachable") return revoked;
      // La sesión se está cerrando.
      if (saved.token === null) return revoked;

      const { token } = saved;
      const next = await (current.status === "signed-in" ? reactivate(current) : activate());
      // Si algo cambió durante la espera, ese estado es más nuevo.
      if (!next || saved.token !== token || state !== current) return revoked;
      setState(next);
      return revoked && next.status === "signed-in" && !next.offline;
    },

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
      setState({ status: "signed-out" });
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
      if (saved.token !== null) await check();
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
      await saved.set({ token: null, closed: [...saved.closed, token] }).catch(() => {});
      await revoke(token);
      const revoked = !saved.closed.includes(token);
      setState(
        revoked ? { status: "signed-out" } : { status: "signed-out", revocationFailed: true },
      );
    },
  };
}
