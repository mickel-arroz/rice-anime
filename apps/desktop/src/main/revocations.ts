import type { TokenStorage } from "./session.ts";

interface RevocationsOptions {
  /** Donde los tokens esperan cifrados, aparte del de la sesión actual. */
  storage: TokenStorage;
  /** Pide a la API que revoque la sesión de ese token. `false` si no se sabe que lo hizo. */
  revoke: (token: string) => Promise<boolean>;
}

/**
 * Tokens de las sesiones cerradas en este Dispositivo que la API aún no ha revocado. Solo se
 * guardan para revocarlos: la app nunca entra con ellos.
 */
export function createRevocations({ storage, revoke }: RevocationsOptions) {
  let loaded: Promise<Set<string>> | undefined;
  let saved = Promise.resolve();

  const pending = () => {
    loaded ??= storage.load().then(parse);
    return loaded;
  };

  /** Guarda de uno en uno, para que un guardado viejo no pise a otro más nuevo. */
  const save = (tokens: Set<string>) => {
    saved = saved
      .then(() => (tokens.size > 0 ? storage.save(JSON.stringify([...tokens])) : storage.clear()))
      // Si el disco falla, siguen en memoria mientras la app esté abierta.
      .catch(() => {});
    return saved;
  };

  /** Intenta revocarlo. Hasta que la API lo confirme, queda pendiente. */
  async function settle(token: string) {
    const revoked = await revoke(token);
    const tokens = await pending();
    if (revoked && tokens.delete(token)) await save(tokens);
    return revoked;
  }

  return {
    has: async (token: string) => (await pending()).has(token),

    /** Lo guarda como pendiente antes de intentarlo, por si la app se cierra a mitad. */
    async add(token: string) {
      const tokens = await pending();
      tokens.add(token);
      await save(tokens);
      return settle(token);
    },

    /** Vuelve a intentar todos. Devuelve si ya no queda ninguno pendiente. */
    async retry() {
      const tokens = await pending();
      await Promise.all([...tokens].map(settle));
      return tokens.size === 0;
    },
  };
}

function parse(content: string | null) {
  try {
    return new Set<string>(JSON.parse(content ?? "[]"));
  } catch {
    return new Set<string>();
  }
}
