interface LoaderOptions<State> {
  /** El estado cuando todavía no se cargó nada. */
  nothing: State;
  /** Pide los datos. Si falla, se conserva lo último cargado. */
  read(): Promise<State>;
  /** Qué se carga, para el registro de errores. */
  name: string;
  onChange(state: State): void;
}

/**
 * Datos de la API que se vuelven a pedir cada cierto tiempo. Hay como mucho una carga en curso y otra
 * pendiente, que empieza al terminar esa: la comparten todos los que piden mientras tanto, y así nadie recibe
 * datos de antes de pedirlos.
 */
export function createLoader<State extends { failed: boolean }>(options: LoaderOptions<State>) {
  const { nothing, read, name, onChange } = options;
  let state = nothing;
  let loading: Promise<boolean> | null = null;
  let pending: Promise<boolean> | null = null;
  /** La carga en curso puede ser de antes de un cambio que ya se ve: lo que traiga no vale. */
  let isStale = false;
  let isDisposed = false;

  const setState = (next: State) => {
    state = next;
    onChange(next);
  };

  async function readOrFail() {
    try {
      return await read();
    } catch (error) {
      console.error(`No se pudieron cargar los ${name}:`, error);
      return { ...state, failed: true };
    }
  }

  async function run() {
    isStale = false;
    const next = await readOrFail();
    if (isDisposed) return false;
    loading = null;
    // Si falló, la pendiente ya lo está volviendo a intentar.
    if (isStale || (pending && next.failed)) return false;
    const isLast = !pending;
    // El mismo estado: no cambió nada, y no hay de qué avisar.
    if (next !== state) setState(next);
    return isLast && !next.failed;
  }

  function start() {
    if (isDisposed) return Promise.resolve(false);
    loading = run();
    return loading;
  }

  return {
    getState: () => state,
    setState,
    isLoading: () => loading !== null || pending !== null,

    /**
     * Aplica un cambio que ya está en la API; sin nada cargado, `change` devuelve el mismo estado. Dice si hay
     * que volver a cargar: por eso, o porque lo que se estaba cargando, que podía ser de antes, ya no vale.
     */
    applySaved(change: (state: State) => State) {
      const wasLoading = loading !== null;
      isStale = true;
      const next = change(state);
      const isSame = next === state;
      if (!isSame) setState(next);
      return wasLoading || isSame;
    },

    /**
     * Carga los datos. Una vez desechado, no hace nada. Devuelve si los trajo: no si falló, ni si se pidió
     * otra carga antes de que terminara.
     */
    async load() {
      if (isDisposed) return false;
      if (state.failed) setState({ ...state, failed: false });
      if (!loading) return pending ?? start();
      const next = () => {
        pending = null;
        return start();
      };
      pending ??= loading.then(next, next);
      return pending;
    },

    /** Espera a la carga en curso, si la hay, y a la pendiente. */
    async loaded() {
      while (pending ?? loading) await (pending ?? loading);
    },

    /** Olvida todo y no vuelve a cargar; por ejemplo, porque se cerró la sesión. */
    dispose() {
      isDisposed = true;
      loading = null;
      pending = null;
      if (state !== nothing) setState(nothing);
    },
  };
}
