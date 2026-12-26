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
  let loading: symbol | null = null;

  const setState = (next: State) => {
    state = next;
    onChange(next);
  };
  const cancel = () => {
    loading = null;
  };

  return {
    getState: () => state,
    setState,
    isLoading: () => loading !== null,
    cancel,

    async load() {
      const current = Symbol();
      loading = current;
      if (state.failed) setState({ ...state, failed: false });
      let next: State;
      try {
        next = await read();
      } catch (error) {
        console.error(`No se pudieron cargar los ${name}:`, error);
        next = { ...state, failed: true };
      }
      if (loading !== current) return;
      loading = null;
      setState(next);
    },

    /** Olvida todo; por ejemplo, porque se cerró la sesión. */
    reset() {
      cancel();
      if (state !== nothing) setState(nothing);
    },
  };
}
