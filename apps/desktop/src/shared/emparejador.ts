/** Cómo va el paso de lo que el Usuario ya seguía al Sitio principal. `null` si no hay nada que decir. */
export type PasoState =
  /** Se están buscando uno a uno. */
  | { status: "running"; done: number; total: number }
  /** Terminó, y el Usuario aún no lo ha leído. `siguen`: los títulos de los que no pasaron. */
  | { status: "finished"; passed: number; siguen: string[] }
  | null;
