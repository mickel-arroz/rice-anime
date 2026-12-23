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
import { createRevocations } from "./revocations.ts";

/** Dónde sobrevive el token entre aperturas de la app. */
export interface TokenStorage {
  load(): Promise<string | null>;
  save(token: string): Promise<void>;
  clear(): Promise<void>;
}

/** Esta instalación de la app. */
export interface LocalDispositivo extends DispositivoRegistration {
  /** El mismo id en cada apertura de la app, con cualquier sesión. */
  id(): Promise<string>;
}

interface SessionOptions {
  storage: TokenStorage;
  /** Otro almacenamiento cifrado, para las sesiones cerradas que la API aún no ha revocado. */
  pendingRevocations: TokenStorage;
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
  storage,
  pendingRevocations,
  api,
  openBrowser,
  canReceiveLinks,
  dispositivo,
  onChange,
}: SessionOptions) {
  let state: SessionState | undefined;
  let stored: Promise<string | null> | undefined;
  /** El login que se espera del navegador. */
  let attempt: LoginAttempt | undefined;

  const revocations = createRevocations({
    storage: pendingRevocations,
    revoke: async (token) => {
      try {
        const response = await send(token, currentSessionPath, { method: "DELETE" });
        // Con 401 la sesión ya no existía.
        return response.ok || response.status === 401;
      } catch {
        return false;
      }
    },
  });

  const currentToken = () => {
    stored ??= loadToken();
    return stored;
  };

  /** El token guardado, salvo que sea de una sesión ya cerrada que no se pudo borrar del disco. */
  async function loadToken() {
    const token = await storage.load();
    if (token === null || !(await revocations.has(token))) return token;
    await storage.clear().catch(() => {});
    return null;
  }

  const setState = (next: SessionState) => {
    state = next;
    onChange(next);
  };

  /** Deja la app sin sesión. El token se olvida aunque falle borrarlo del disco. */
  async function forget(next: SessionState) {
    stored = Promise.resolve(null);
    setState(next);
    await storage.clear();
  }

  /** Petición a la API con ese token y el id del Dispositivo. */
  async function send(token: string, path: string, init?: RequestInit) {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${token}`);
    headers.set(dispositivoIdHeader, await dispositivo.id());
    return api.request(path, { ...init, headers });
  }

  /** Petición a la API con la sesión actual y el id del Dispositivo. Un 401 cierra la sesión. */
  async function request(path: string, init?: RequestInit) {
    const token = await currentToken();
    if (token === null) throw new Error("No hay sesión");

    const response = await send(token, path, init);
    // El token pudo cambiar durante la espera: un 401 atrasado no cierra la sesión nueva.
    if (response.status === 401 && (await currentToken()) === token) {
      await forget({ status: "signed-out" });
    }
    return response;
  }

  /** Pregunta a la API de quién es la sesión guardada y registra este Dispositivo. */
  async function check() {
    const checked = stored;
    setState({ status: "loading" });
    const next = await activate();
    // Si la sesión cambió durante la espera, ya se avisó un estado más nuevo.
    if (next && stored === checked) setState(next);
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
    const token = await currentToken();
    if (!state) {
      retryRevocations();
      if (token === null) setState({ status: "signed-out" });
      else check();
    }
    return state ?? { status: "loading" };
  }

  /** Revoca las sesiones cerradas sin conexión. Devuelve si ya no queda ninguna pendiente. */
  async function retryRevocations() {
    const done = await revocations.retry();
    if (done && state?.status === "signed-out" && state.revocationFailed) {
      const { revocationFailed: _, ...rest } = state;
      setState(rest);
    }
    return done;
  }

  /** Empieza a usar el token de una sesión recién creada y lo guarda. */
  async function start(token: string) {
    if (await revocations.has(token)) return;
    await storage.save(token);
    stored = Promise.resolve(token);
    await check();
    retryRevocations();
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
      const revoked = await retryRevocations();
      const current = state;
      if (current?.status !== "signed-in" && current?.status !== "unreachable") return revoked;

      const checked = stored;
      const next = await (current.status === "signed-in" ? reactivate(current) : activate());
      // Si algo cambió durante la espera, ese estado es más nuevo.
      if (!next || stored !== checked || state !== current) return revoked;
      setState(next);
      return revoked && next.status === "signed-in" && !next.offline;
    },

    /**
     * Abre el login en el navegador. Si ya se esperaba uno, abre el mismo: así sirve cualquiera de
     * las pestañas que el Usuario termine.
     */
    async signIn() {
      if ((await currentToken()) !== null) return;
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
      if ((await currentToken()) !== null) await check();
    },

    /**
     * Revoca la sesión en la API y deja este Dispositivo sin ella, aunque la API falle: quien
     * cierra sesión espera dejar la computadora sin acceso. En ese caso se revoca más tarde.
     */
    async signOut() {
      const token = await currentToken();
      if (token === null) return;
      const revoked = await revocations.add(token);
      // Un 401 en otra petición pudo cerrarla durante la espera.
      if ((await currentToken()) !== token) return;
      await forget(
        revoked ? { status: "signed-out" } : { status: "signed-out", revocationFailed: true },
      );
    },
  };
}
