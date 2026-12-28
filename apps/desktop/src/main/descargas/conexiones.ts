import {
  conexionesPorServidor,
  maxConexiones,
  recoverConexionMs,
  retryConexionMs,
} from "@rice-anime/shared";

/** Un sitio para una conexión con el Servidor. Hay que soltarlo al terminar. */
export interface Conexion {
  /**
   * El Servidor falló en esta. Si tenía compañía, pudo ser por ser demasiadas: desde ahora habrá menos, y
   * devuelve `true`. Si estuvo siempre sola, el problema es otro. `isRefusal` si la rechazó; si no, se cortó.
   */
  giveUp(isRefusal: boolean): boolean;
  release(): void;
}

export type Conexiones = ReturnType<typeof createConexiones>;
export type Cupo = ReturnType<typeof createCupo>;

/**
 * Cuántas conexiones se abren a la vez con un Servidor. Empieza por todas, baja con cada fallo y vuelve a
 * subir de una en una mientras siga llegando el video: pronto tras un corte, y despacio tras un rechazo.
 */
export function createCupo(
  max: number,
  { recoverMs = recoverConexionMs, refusedMs = retryConexionMs } = {},
) {
  let limit = max;
  let changedAt = 0;
  let riseMs = recoverMs;
  const riseBy = (count: number) => {
    limit = Math.min(max, limit + count);
    changedAt = performance.now();
  };
  const risesDue = () => Math.floor((performance.now() - changedAt) / riseMs);

  return {
    limit: () => limit,
    lower(isRefusal: boolean) {
      // Un corte después de un rechazo no quita la cautela.
      if (limit === max) riseMs = recoverMs;
      if (isRefusal) riseMs = refusedMs;
      limit = Math.max(1, limit - 1);
      changedAt = performance.now();
    },
    /** Llegó algo. Devuelve si con eso cabe otra: si nada llega, probar con más no lo arregla. */
    arrived() {
      if (limit === max || risesDue() < 1) return false;
      riseBy(1);
      return true;
    },
    /** Lo que se ha descansado de ese Servidor también cuenta. */
    rested: () => riseBy(limit === max ? 0 : risesDue()),
    /** Lo que falló no era del Servidor: vuelve a usar todas. */
    reset: () => riseBy(max),
  };
}

/** Los sitios que se reparten las conexiones de un video. */
export function createConexiones(cupo = createCupo(maxConexiones)) {
  const open = new Set<{ hadCompany: boolean }>();
  const waiting: { isUrgent(): boolean; enter(conexion: Conexion): void }[] = [];

  function take(): Conexion | null {
    if (open.size >= cupo.limit()) return null;
    const one = { hadCompany: open.size > 0 };
    for (const other of open) other.hadCompany = true;
    open.add(one);
    return {
      giveUp(isRefusal) {
        if (one.hadCompany) cupo.lower(isRefusal);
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

    /** Llegó algo del video. Devuelve si ahora hay un sitio más. */
    arrived() {
      const hasRisen = cupo.arrived();
      if (hasRisen) letIn();
      return hasRisen;
    },

    reset() {
      cupo.reset();
      letIn();
    },
  };
}

/**
 * Las de cada Servidor, por su nombre. Lo que uno rechazó se recuerda de un intento a otro, y de un Episodio
 * al siguiente: volver a abrirlas todas sería buscar que nos bloquee.
 */
export function createConexionesPorServidor(waits?: Parameters<typeof createCupo>[1]) {
  const cupos = new Map<string, Cupo>();
  return (servidor: string): Conexiones => {
    const name = servidor.toLowerCase();
    const cupo = cupos.get(name) ?? createCupo(conexionesPorServidor[name] ?? maxConexiones, waits);
    cupos.set(name, cupo);
    cupo.rested();
    return createConexiones(cupo);
  };
}
