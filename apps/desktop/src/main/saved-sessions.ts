import type { SecretFile } from "./token-storage.ts";

interface Sessions {
  /** La sesión con la que se usa la app. */
  readonly token: string | null;
  /** Sesiones cerradas que la API aún no ha revocado. Nunca sirven para entrar. */
  readonly closed: readonly string[];
}

const none: Sessions = { token: null, closed: [] };

/**
 * Las sesiones de este Dispositivo, en un solo archivo cifrado: una sesión pasa de abierta a
 * cerrada de una vez. La memoria manda y el disco la sigue. Hay que cargarlas antes de usarlas.
 */
export function createSavedSessions(file: SecretFile) {
  let current = none;
  let onDisk = none;
  let loaded: Promise<void> | undefined;
  let queue = Promise.resolve();

  async function write() {
    const next = current;
    if (next === onDisk) return;
    try {
      if (next.token === null && next.closed.length === 0) await file.clear();
      else await file.save(JSON.stringify(next));
      onDisk = next;
    } catch (error) {
      // Mejor olvidar qué falta revocar que dejar en el disco un token con el que se entraría.
      if (onDisk.token !== null && onDisk.token !== next.token) {
        await file.clear();
        onDisk = none;
      }
      throw error;
    }
  }

  /** Deja el disco como la memoria, si no lo está ya. Rechaza si el disco falla. */
  function sync() {
    // De uno en uno, para que un guardado viejo no pise a otro más nuevo.
    const written = queue.then(write);
    queue = written.catch(() => {});
    return written;
  }

  return {
    load() {
      loaded ??= file.load().then((text) => {
        current = onDisk = parse(text);
      });
      return loaded;
    },
    get token() {
      return current.token;
    },
    get closed() {
      return current.closed;
    },
    /** Cambia la memoria enseguida, y después el disco. */
    set(change: Partial<Sessions>) {
      current = { ...current, ...change };
      return sync();
    },
    sync,
  };
}

/** Un archivo que no se entiende cuenta como no tener sesiones: toca iniciar sesión. */
function parse(text: string | null): Sessions {
  try {
    const { token, closed } = JSON.parse(text ?? "");
    const isValid =
      (token === null || typeof token === "string") &&
      Array.isArray(closed) &&
      closed.every((item) => typeof item === "string");
    return isValid ? { token, closed } : none;
  } catch {
    return none;
  }
}
