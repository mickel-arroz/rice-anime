import { maxConexiones } from "@rice-anime/shared";

/** Un sitio para una conexión con el Servidor. Hay que soltarlo al terminar. */
export interface Conexion {
  /**
   * El Servidor falló en esta. Si tenía compañía, pudo ser por ser demasiadas: desde ahora habrá menos, y
   * devuelve `true`. Si estuvo siempre sola, el problema es otro.
   */
  giveUp(): boolean;
  release(): void;
}

export type Conexiones = ReturnType<typeof createConexiones>;

/** Cuántas conexiones se abren a la vez con el Servidor de un video. Empieza por todas las que caben. */
export function createConexiones(max = maxConexiones) {
  let limit = max;
  const open = new Set<{ hadCompany: boolean }>();
  const waiting: { isUrgent(): boolean; enter(conexion: Conexion): void }[] = [];

  function take(): Conexion | null {
    if (open.size >= limit) return null;
    const one = { hadCompany: open.size > 0 };
    for (const other of open) other.hadCompany = true;
    open.add(one);
    return {
      giveUp() {
        if (one.hadCompany) limit = Math.max(1, limit - 1);
        return one.hadCompany;
      },
      release() {
        open.delete(one);
        letIn();
      },
    };
  }

  /** Da los sitios libres a los que esperan: antes a los urgentes, y si no por orden. */
  function letIn() {
    while (waiting.length > 0) {
      const conexion = take();
      if (!conexion) return;
      const urgent = waiting.findIndex(({ isUrgent }) => isUrgent());
      const [next] = waiting.splice(Math.max(0, urgent), 1);
      next?.enter(conexion);
    }
  }

  return {
    /** Ya solo se usa una. */
    isSingle: () => limit === 1,

    /** Un sitio, o `null` si no queda ninguno. */
    take,

    /** Espera a que haya un sitio. Falla si se detiene `signal`. */
    async wait(signal: AbortSignal, isUrgent: () => boolean = () => true): Promise<Conexion> {
      signal.throwIfAborted();
      const { promise, resolve, reject } = Promise.withResolvers<Conexion>();
      const one = { isUrgent, enter: resolve };
      const leave = () => {
        const index = waiting.indexOf(one);
        if (index >= 0) waiting.splice(index, 1);
        reject(signal.reason);
      };
      signal.addEventListener("abort", leave, { once: true });
      waiting.push(one);
      letIn();
      return promise.finally(() => signal.removeEventListener("abort", leave));
    },

    /** Lo que falló no era del Servidor: vuelve a usar todas. */
    reset() {
      limit = max;
      letIn();
    },
  };
}
