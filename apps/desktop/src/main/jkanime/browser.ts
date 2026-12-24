import type { JkanimeReading, JkanimeState } from "../../shared/jkanime.ts";
import { isVerificationPage, type Page } from "./reader.ts";
import { createVerification, type VerificationOptions } from "./verification.ts";

export type { VerificationWindow, VerificationWindowEvents } from "./verification.ts";

/** Una página abierta, que todavía puede pedirle datos a jkanime. */
export interface OpenPage extends Page {
  /** Envía un formulario a otra ruta del sitio, como lo haría la propia página. */
  post(path: string, fields: Record<string, string>): Promise<Page>;
}

export interface ReadOptions {
  /** Para dejar de leer, o de esperar la verificación. */
  signal: AbortSignal;
  /**
   * Cuánto espera, como mucho, a que el Usuario pase la Verificación anti-bots; sin él, no hay
   * límite. Con 0 es un sondeo: anota que hace falta, sin pedírsela al Usuario.
   */
  verificationMs?: number;
  /** Con la app en segundo plano, notifica también una verificación que ya hacía falta. */
  notifyAgain?: boolean;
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
  const getState = (): JkanimeState => ({ needsVerification: verification.isNeeded() });
  const verification = createVerification(verificationOptions, () => onStateChange(getState()));

  /** Lee la página una vez. */
  const readOnce = <T>(url: string, parse: Parse<T>, signal: AbortSignal) =>
    withPage(url, signal, async (page): Promise<JkanimeReading<T>> => {
      const blocked = blockOf(page);
      if (blocked) return { status: blocked };
      verification.pageRead();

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
    { signal, verificationMs, notifyAgain = false }: ReadOptions,
  ): Promise<JkanimeReading<T>> {
    for (let attempt = 0; ; attempt++) {
      const reading = await untilAborted(readOnce(url, parse, signal), signal);
      if (reading.status !== "verification") return reading;
      // Si la vuelve a pedir recién resuelta, abrir otra ventana sería un bucle.
      const prompt = attempt === 0 && verificationMs !== 0;
      const solved = verification.wait({ prompt, notifyAgain: prompt && notifyAgain });
      if (!(await isSolvedWithin(solved, verificationMs, signal))) return reading;
    }
  }

  return {
    /**
     * Lee una página con una función del lector, que falla si no la entiende y puede pedir más
     * datos antes de que se cierre. Mientras falte la verificación no termina, salvo que tenga un
     * límite, y al pasarla empieza de nuevo.
     */
    async read<T>(url: string, parse: Parse<T>, options: ReadOptions): Promise<JkanimeReading<T>> {
      const { signal } = options;
      if (signal.aborted) return { status: "cancelled" };
      try {
        return await readVerified(url, parse, options);
      } catch {
        return { status: signal.aborted ? "cancelled" : "unresponsive" };
      }
    },
    getState,

    /**
     * Espera a que el Usuario pase la verificación que pide una página abierta en otra ventana, como la
     * de un reproductor.
     */
    async waitVerification(url: string, signal: AbortSignal): Promise<void> {
      const solved = verification.wait({ prompt: true, notifyAgain: false, url });
      try {
        await untilAborted(solved, signal);
      } catch (error) {
        verification.drop(url);
        throw error;
      }
    },
    /** Abre la ventana de verificación, o la trae al frente. No hace nada si no hace falta. */
    openVerification: verification.open,
  };
}

type Parse<T> = (page: OpenPage) => T | Promise<T>;
type Block = "verification" | "unresponsive";

/** Por qué jkanime no entregó lo que se le pidió, o `null` si lo entregó. */
function blockOf(page: Page): Block | null {
  if (isVerificationPage(page)) return "verification";
  return isServerError(page.status) ? "unresponsive" : null;
}

/** Errores pasajeros o bloqueos; 419 es una sesión caducada. Un 404 no lo es: lo interpreta el lector. */
const isServerError = (status: number) => status >= 500 || [403, 408, 419, 429].includes(status);

/** Espera a que se pase la verificación, hasta ese límite si lo hay. */
async function isSolvedWithin(solved: Promise<void>, ms: number | undefined, signal: AbortSignal) {
  const tired = Promise.withResolvers<boolean>();
  const timer = ms === undefined ? undefined : setTimeout(() => tired.resolve(false), ms);
  try {
    return await untilAborted(Promise.race([solved.then(() => true), tired.promise]), signal);
  } finally {
    clearTimeout(timer);
  }
}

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
