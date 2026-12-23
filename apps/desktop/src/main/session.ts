import {
  currentDispositivoPath,
  currentSessionPath,
  currentUserPath,
  type DispositivoRegistration,
  dispositivoIdHeader,
  dispositivo as dispositivoSchema,
  usuario,
} from "@rice-anime/shared";
import type { SessionState } from "../shared/ipc.ts";
import type { ApiClient } from "./api-client.ts";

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
  api: Pick<ApiClient, "request">;
  dispositivo: LocalDispositivo;
  onChange: (state: SessionState) => void;
}

export type Session = ReturnType<typeof createSession>;

/** La sesión del Usuario en este Dispositivo. Es la única que conoce el token. */
export function createSession({ storage, api, dispositivo, onChange }: SessionOptions) {
  let state: SessionState | undefined;
  let stored: Promise<string | null> | undefined;

  const currentToken = () => {
    stored ??= storage.load();
    return stored;
  };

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

  /** Petición a la API con la sesión actual y el id del Dispositivo. Un 401 cierra la sesión. */
  async function request(path: string, init?: RequestInit) {
    const token = await currentToken();
    if (token === null) throw new Error("No hay sesión");

    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${token}`);
    headers.set(dispositivoIdHeader, await dispositivo.id());
    const response = await api.request(path, { ...init, headers });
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

  /** `undefined` si la API respondió 401: `request` ya cerró la sesión. */
  async function activate(): Promise<SessionState | undefined> {
    try {
      const { name, os } = dispositivo;
      const responses = await Promise.all([
        request(currentUserPath),
        request(currentDispositivoPath, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, os } satisfies DispositivoRegistration),
        }),
      ]);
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

  return {
    request,

    /** Responde sin esperar a la API: si hay un token por comprobar, avisa por `onChange`. */
    async getState(): Promise<SessionState> {
      const token = await currentToken();
      if (!state) {
        if (token === null) setState({ status: "signed-out" });
        else check();
      }
      return state ?? { status: "loading" };
    },

    /** Vuelve a comprobar la sesión guardada, por ejemplo después de un fallo de conexión. */
    async retry() {
      if ((await currentToken()) !== null) await check();
    },

    /** Empieza a usar el token de una sesión recién creada y lo guarda. */
    async start(token: string) {
      await storage.save(token);
      stored = Promise.resolve(token);
      await check();
    },

    /**
     * Revoca la sesión en la API y borra el token de este Dispositivo. El token se borra aunque
     * la API falle: quien cierra sesión espera dejar la computadora sin acceso.
     */
    async signOut() {
      if ((await currentToken()) === null) return;
      const revoked = await request(currentSessionPath, { method: "DELETE" }).then(
        // Con 401 la sesión ya no existía.
        (response) => response.ok || response.status === 401,
        () => false,
      );
      await forget(
        revoked ? { status: "signed-out" } : { status: "signed-out", revocationFailed: true },
      );
    },
  };
}
