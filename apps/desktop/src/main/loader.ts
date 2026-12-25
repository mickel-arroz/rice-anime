interface LoaderOptions<State> {
  /** El estado cuando todavía no se cargó nada. */
  nothing: State;
  /** Pide los datos. Si falla, se conserva lo último cargado. */
  read(): Promise<State>;
  /** Qué se carga, para el registro de errores. */
  name: string;
  onChange(state: State): void;
}

/** Datos de la API que se vuelven a pedir cada cierto tiempo. Solo cuenta la última carga. */
export function createLoader<State extends { failed: boolean }>(options: LoaderOptions<State>) {
  const { nothing, read, name, onChange } = options;
  let state = nothing;
  /** La carga en curso. Otra posterior, o cancelarla, la deja sin efecto. */
  let loading: Promise<State> | null = null;
  let isDisposed = false;

  const setState = (next: State) => {
    state = next;
    onChange(next);
  };
  const cancel = () => {
    loading = null;
  };

  /** Olvida lo cargado, y deja sin efecto la carga en curso. */
  function reset() {
    cancel();
    if (state !== nothing) setState(nothing);
  }

  async function readOrFail() {
    try {
      return await read();
    } catch (error) {
      console.error(`No se pudieron cargar los ${name}:`, error);
      return { ...state, failed: true };
    }
  }

  return {
    getState: () => state,
    setState,
    isLoading: () => loading !== null,
    cancel,

    /**
     * Carga los datos. Una vez desechado, no hace nada. Devuelve si los trajo: no si falló, ni si otra carga
     * la reemplazó.
     */
    async load() {
      if (isDisposed) return false;
      if (state.failed) setState({ ...state, failed: false });
      const current = readOrFail();
      loading = current;
      const next = await current;
      if (loading !== current) return false;
      loading = null;
      setState(next);
      return !next.failed;
    },

    /** Espera a la carga en curso, si la hay, y a las que la reemplacen. */
    async loaded() {
      while (loading) await loading;
    },

    /** Olvida todo y no vuelve a cargar; por ejemplo, porque se cerró la sesión. */
    dispose() {
      isDisposed = true;
      reset();
    },
  };
}
