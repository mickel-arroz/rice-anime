import type { JkanimeReading, JkanimeState } from "../../shared/jkanime.ts";
import { isVerificationPage, type Page } from "./reader.ts";
import { createVerification, type VerificationOptions } from "./verification.ts";

export type { VerificationWindow, VerificationWindowEvents } from "./verification.ts";

interface JkanimeBrowserOptions extends VerificationOptions {
  /** Carga una página en una ventana oculta. Falla si jkanime no responde a tiempo. */
  loadPage(url: string, signal: AbortSignal): Promise<Page>;
  onStateChange(state: JkanimeState): void;
}

export type JkanimeBrowser = ReturnType<typeof createJkanimeBrowser>;

/**
 * El Navegador de jkanime: lee sus páginas y, cuando piden la Verificación anti-bots, espera a que
 * el Usuario la pase y sigue solo.
 */
export function createJkanimeBrowser({
  loadPage,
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

  /** Repite la carga hasta que jkanime no pida la verificación. */
  async function loadVerified(url: string, signal: AbortSignal) {
    for (let attempt = 0; ; attempt++) {
      const page = await untilAborted(loadPage(url, signal), signal);
      if (!isVerificationPage(page)) return page;
      // Si la vuelve a pedir recién resuelta, abrir otra ventana sería un bucle.
      await untilAborted(verification.wait({ prompt: attempt === 0 }), signal);
    }
  }

  return {
    /**
     * Lee una página con una función del lector, que falla si no la entiende. Mientras falte la
     * verificación no termina; `signal` sirve para dejar de esperar.
     */
    async read<T>(
      url: string,
      parse: (page: Page) => T,
      signal: AbortSignal,
    ): Promise<JkanimeReading<T>> {
      let page: Page;
      try {
        page = await loadVerified(url, signal);
      } catch {
        if (signal.aborted) return { status: "cancelled" };
        setProblem("unresponsive");
        return { status: "unresponsive" };
      }
      if (isServerError(page.status)) {
        setProblem("unresponsive");
        return { status: "unresponsive" };
      }
      verification.finish();
      try {
        const value = parse(page);
        setProblem(null);
        return { status: "read", value };
      } catch (error) {
        console.error(`No se entendió ${url}:`, error);
        setProblem("changed");
        return { status: "changed" };
      }
    },
    getState,
    /** Abre la ventana de verificación, o la trae al frente. No hace nada si no hace falta. */
    openVerification: verification.open,
    /** Cierra la ventana de verificación sin darla por resuelta. */
    closeVerification: verification.close,
  };
}

/** Errores pasajeros o bloqueos. Un 404 no lo es: lo interpreta el lector. */
const isServerError = (status: number) =>
  status >= 500 || status === 403 || status === 408 || status === 429;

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
