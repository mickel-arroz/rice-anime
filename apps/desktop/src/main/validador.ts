import { type FichaRef, fichaKey, fichaRef, hasFicha, type Seguimiento } from "@rice-anime/shared";
import {
  type AnimeValidado,
  noValidarTodos,
  type SinCarpeta,
  type Validacion,
  type ValidarTodosState,
} from "../shared/validar.ts";
import type { OpenRoot } from "./descargas/descargar.ts";
import { type Operacion, openIn } from "./descargas/operacion.ts";
import type { SignedInSession } from "./session.ts";

export interface ValidadorOptions {
  openRoot: OpenRoot;
  /** Los Seguimientos que se conocen ahora, o `null` si no se cargaron. */
  getSeguidos(): Seguimiento[] | null;
  /** Espera a que carguen, o los vuelve a pedir si no se pudo. */
  loadSeguidos(): Promise<void>;
  /**
   * Valida un Anime, en la Carpeta raíz de esa operación. Con la señal, ya no registra nada: se eligió otra, o salió
   * el Usuario.
   */
  validar(seguido: Seguimiento, signal: AbortSignal, operacion: Operacion): Promise<Validacion>;
  onChange(state: ValidarTodosState): void;
}

const failed: Validacion = { status: "failed" };

/**
 * Valida lo que sigue un Usuario, siempre un Anime detrás de otro: el que pide en su Detalle, el que empieza a
 * seguir, y todos cuando lo pide o al elegir la Carpeta raíz.
 */
export function createValidador(options: ValidadorOptions) {
  const { openRoot, getSeguidos, loadSeguidos, onChange } = options;
  let state = noValidarTodos;
  /** Se corta al elegir otra Carpeta raíz. */
  let carpeta = new AbortController();
  /** Lo que ya se pidió de cada Anime en la última vuelta por todos, por su Ficha principal. */
  let vuelta = new Map<string, Promise<Validacion>>();
  /** Termina con el último que está esperando. */
  let turno: Promise<unknown> = Promise.resolve();
  let isOffline = false;
  let isDisposed = false;

  const setState = (next: ValidarTodosState) => {
    state = next;
    onChange(next);
  };
  const find = (ficha: FichaRef) => getSeguidos()?.find((one) => hasFicha(one, ficha));

  /** Qué le pasa a la Carpeta raíz, o `null` si se puede usar. */
  async function sinCarpeta(operacion: Operacion): Promise<SinCarpeta | null> {
    const { opened } = await openIn(operacion, openRoot);
    return opened.ok ? null : { status: "no-folder", path: opened.path, problem: opened.problem };
  }

  /** Lo valida cuando termine el que va antes. */
  function enTurno(seguido: Seguimiento): Promise<Validacion> {
    const { signal } = carpeta;
    const validacion = turno.then(async () => {
      const operacion: Operacion = {};
      try {
        // Sin carpeta no hay nada que preguntarle a la API.
        const problem = signal.aborted ? failed : await sinCarpeta(operacion);
        return problem ?? (await options.validar(seguido, signal, operacion));
      } catch (error) {
        console.error(`No se pudo validar ${fichaKey(seguido)}:`, error);
        return failed;
      }
    });
    turno = validacion;
    return validacion;
  }

  /** Lo valida como parte de la vuelta por todos, una sola vez. */
  function enVuelta(seguido: Seguimiento) {
    const key = fichaKey(seguido);
    const validacion = vuelta.get(key) ?? enTurno(seguido);
    vuelta.set(key, validacion);
    return validacion;
  }

  async function validarTodos() {
    const { signal } = carpeta;
    vuelta = new Map();
    setState({ status: "searching", done: 0, total: null });
    await loadSeguidos();
    if (signal.aborted) return;
    const seguidos = getSeguidos();
    if (!seguidos) return setState({ status: "failed" });
    if (seguidos.length === 0) return setState(noValidarTodos);

    const total = seguidos.length;
    const animes: AnimeValidado[] = [];
    let problem: SinCarpeta | null = null;
    for (const [done, one] of seguidos.entries()) {
      setState({ status: "searching", done, total });
      // Pudo dejar de seguirlo, o cambiar su inicio, mientras tanto.
      const seguido = find(one);
      if (!seguido) continue;
      const validacion = await enVuelta(seguido);
      if (signal.aborted) return;
      if (validacion.status === "no-folder") {
        problem = validacion;
        break;
      }
      const { sitio, slug, title, imageUrl } = seguido;
      animes.push({ sitio, slug, title, imageUrl, validacion });
    }
    setState({ status: "done", animes, total, problem });
  }

  /**
   * El de su Detalle, desde cualquiera de sus Fichas. `isFolderJustChosen`: se acaba de elegir la Carpeta raíz
   * ahí mismo, así que ya se están validando todos, y lo que se quiere saber es qué encontró en este.
   */
  async function validar(wanted: FichaRef, isFolderJustChosen = false): Promise<Validacion> {
    // Llega por IPC: el tipo no garantiza el valor.
    const ficha = fichaRef.parse(wanted);
    const seguido = find(ficha);
    if (!seguido) return failed;
    const { signal } = carpeta;
    const isWaiting = state.status === "searching" && !vuelta.has(fichaKey(seguido));
    const validacion = await (isWaiting || isFolderJustChosen
      ? enVuelta(seguido)
      : enTurno(seguido));
    return signal.aborted && !isDisposed ? validar(ficha, true) : validacion;
  }

  return {
    getState: () => state,
    validar,

    /** "Validar todos". Si ya está en ello, no empieza otra vez. */
    validarTodos() {
      if (state.status !== "searching" && !isDisposed) void validarTodos();
    },

    /** Eligió una Carpeta raíz que sirve: valida todos en ella, y deja lo que hacía con la anterior. */
    folderChosen() {
      if (isDisposed) return;
      carpeta.abort();
      carpeta = new AbortController();
      vuelta = new Map();
      if (isOffline) setState({ status: "offline" });
      else void validarTodos();
    },

    /** Empezó a seguir ese Anime. Termina cuando está validado, o no se pudo. */
    async followed(seguido: Seguimiento) {
      await enTurno(seguido);
    },

    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      isOffline = offline;
    },

    /** Lo registrado queda; lo que falte por mirar no sigue solo. */
    dispose() {
      isDisposed = true;
      carpeta.abort();
      if (state !== noValidarTodos) setState(noValidarTodos);
    },
  };
}
