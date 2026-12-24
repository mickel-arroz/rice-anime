import type { JkanimeReading, JkanimeState } from "../../shared/jkanime.ts";
import { isVerificationPage, type Page } from "./reader.ts";
import { createVerification, type VerificationOptions } from "./verification.ts";

export type { VerificationWindow, VerificationWindowEvents } from "./verification.ts";

/** Una página abierta, que todavía puede pedirle datos a jkanime. */
export interface OpenPage extends Page {
  /** Envía un formulario a otra ruta del sitio, como lo haría la propia página. */
  post(path: string, fields: Record<string, string>): Promise<Page>;
}

interface JkanimeBrowserOptions extends VerificationOptions {
  /**
   * Abre una página en una ventana oculta, se la entrega a `use` y la cierra cuando este termina.
   * Falla si jkanime no responde a tiempo, o si la ventana se pierde.
   */
  withPage<T>(url: string, signal: AbortSignal, use: (page: OpenPage) => Promise<T>): Promise<T>;
  onStateChange(state: JkanimeState): void;
}

export type JkanimeBrowser = ReturnType<typeof createJkanimeBrowser>;

/**
 * El Navegador de jkanime: lee sus páginas y, cuando piden la Verificación anti-bots, espera a que
 * el Usuario la pase y sigue solo.
 */
export function createJkanimeBrowser({
  withPage,
  onStateChange,
  ...verificationOptions
}: JkanimeBrowserOptions) {
  let problem: JkanimeState["problem"] = null;

  const getState = (): JkanimeState => ({ needsVerification: verification.isNeeded(), problem });
  const verification = createVerification(verificationOptions, () => onStateChange(getState()));

  const setProblem = (next: JkanimeState["problem"]) => {
    if (next === problem) return;
    problem = next;
    onStateChange(getState());
  };

  /** Lee la página una vez. */
  const readOnce = <T>(url: string, parse: Parse<T>, signal: AbortSignal) =>
    withPage(url, signal, async (page): Promise<Attempt<T>> => {
      const blocked = blockOf(page);
      if (blocked) return { status: blocked };
      verification.finish();

      /** Por qué se cortó, si fue al pedir más datos: no es que la página haya cambiado. */
      let stopped: Block | null = null;
      // Al lector solo le llegan respuestas buenas: con cualquier otra, la lectura termina.
      const post: OpenPage["post"] = async (path, fields) => {
        const response = await page.post(path, fields).catch(() => null);
        stopped = response ? blockOf(response) : "unresponsive";
        if (!response || stopped) throw new Error(`${path} no se pudo leer`);
        return response;
      };
      try {
        return { status: "read", value: await parse({ ...page, post }) };
      } catch (error) {
        if (stopped) return { status: stopped };
        console.error(`No se entendió ${url}:`, error);
        return { status: "changed" };
      }
    });

  /** Repite la lectura hasta que jkanime no pida la verificación. */
  async function readVerified<T>(
    url: string,
    parse: Parse<T>,
    signal: AbortSignal,
    onWaiting: (waiting: boolean) => void,
  ) {
    for (let attempt = 0; ; attempt++) {
      const reading = await untilAborted(readOnce(url, parse, signal), signal);
      if (reading.status !== "verification") return reading;
      onWaiting(true);
      // Si la vuelve a pedir recién resuelta, abrir otra ventana sería un bucle.
      await untilAborted(verification.wait({ prompt: attempt === 0 }), signal);
      onWaiting(false);
    }
  }

  return {
    /**
     * Lee una página con una función del lector, que falla si no la entiende y puede pedir más
     * datos antes de que se cierre. Mientras falte la verificación no termina, y al pasarla empieza
     * de nuevo; `signal` sirve para dejar de esperar, y `onWaiting` dice cuándo está esperando.
     */
    async read<T>(
      url: string,
      parse: Parse<T>,
      signal: AbortSignal,
      onWaiting: (waiting: boolean) => void = () => {},
    ): Promise<JkanimeReading<T>> {
      if (signal.aborted) return { status: "cancelled" };
      let reading: JkanimeReading<T>;
      try {
        reading = await readVerified(url, parse, signal, onWaiting);
      } catch {
        if (signal.aborted) return { status: "cancelled" };
        reading = { status: "unresponsive" };
      }
      if (reading.status !== "cancelled") {
        setProblem(reading.status === "read" ? null : reading.status);
      }
      return reading;
    },
    getState,
    /** Abre la ventana de verificación, o la trae al frente. No hace nada si no hace falta. */
    openVerification: verification.open,
    /** Cierra la ventana de verificación sin darla por resuelta. */
    closeVerification: verification.close,
  };
}

type Parse<T> = (page: OpenPage) => T | Promise<T>;
type Block = "verification" | "unresponsive";
/** El resultado de un intento, que puede encontrarse con la verificación. */
type Attempt<T> = JkanimeReading<T> | { status: "verification" };

/** Por qué jkanime no entregó lo que se le pidió, o `null` si lo entregó. */
function blockOf(page: Page): Block | null {
  if (isVerificationPage(page)) return "verification";
  return isServerError(page.status) ? "unresponsive" : null;
}

/** Errores pasajeros o bloqueos; 419 es una sesión caducada. Un 404 no lo es: lo interpreta el lector. */
const isServerError = (status: number) => status >= 500 || [403, 408, 419, 429].includes(status);

/** Espera una promesa, pero solo mientras no se cancele. */
async function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  const aborted = Promise.withResolvers<never>();
  const onAbort = () => aborted.reject(signal.reason);
  if (signal.aborted) onAbort();
  else signal.addEventListener("abort", onAbort, { once: true });
  try {
    return await Promise.race([aborted.promise, promise]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
