import type { SitioReading, SitioState, WhenAsked } from "../../shared/sitios.ts";
import type { OpenPage, Page } from "./adapter.ts";
import { createVerification, type VerificationOptions } from "./verification.ts";

export type { VerificationWindow, VerificationWindowEvents } from "./verification.ts";

export interface ReadOptions {
  /** Para dejar de leer, o de esperar la verificación. */
  signal: AbortSignal;
  /** Qué hace si piden la Verificación anti-bots. Sin decirlo, la espera. */
  whenAsked?: WhenAsked;
  /** Cuánto la espera, como mucho. Sin él, no hay límite. */
  verificationMs?: number;
  /** Con la app en segundo plano, notifica también una verificación que ya hacía falta. */
  notifyAgain?: boolean;
}

interface SitioBrowserOptions extends VerificationOptions {
  /**
   * Si es libre y pide la Verificación anti-bots, es que no responde: al Usuario no se le pide pasarla. Lo dice la
   * API, y puede cambiar con la app abierta.
   */
  isLibre(): boolean;
  /** Si está activo. Apagado, ni se le pide la verificación al Usuario ni se vuelve a leer. Sin decirlo, lo está. */
  isUsed?(): boolean;
  /**
   * Abre una página en una ventana oculta, se la entrega a `use` y la cierra cuando este termina.
   * Falla si el Sitio no responde a tiempo, o si la ventana se pierde.
   */
  withPage<T>(url: string, signal: AbortSignal, use: (page: OpenPage) => Promise<T>): Promise<T>;
  /** Cambió si hace falta la verificación. */
  onStateChange(): void;
}

export type SitioBrowser = ReturnType<typeof createSitioBrowser>;

/**
 * El Navegador de un Sitio: lee sus páginas y, cuando piden la Verificación anti-bots, espera a que
 * el Usuario la pase y sigue solo. La de un Sitio libre no la espera: cuenta como que no responde.
 */
export function createSitioBrowser({
  isLibre,
  isUsed = () => true,
  withPage,
  onStateChange,
  ...verificationOptions
}: SitioBrowserOptions) {
  const { isVerificationPage } = verificationOptions;
  const getState = (): Omit<SitioState, "caida"> => ({
    needsVerification: verification.isNeeded(),
    isBlocked: verification.isNeededEverywhere(),
  });
  const verification = createVerification(verificationOptions, onStateChange);

  /** Al Usuario se le puede pedir que la pase. */
  const canAsk = () => isUsed() && !isLibre();

  /** Por qué el Sitio no entregó lo que se le pidió, o `null` si lo entregó. */
  function blockOf(page: Page): Block | null {
    if (isVerificationPage(page)) return canAsk() ? "verification" : "unresponsive";
    return isServerError(page.status) ? "unresponsive" : null;
  }

  /** Lee la página una vez. */
  const readOnce = <T>(url: string, parse: Parse<T>, signal: AbortSignal) =>
    withPage(url, signal, async (page): Promise<SitioReading<T>> => {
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

  /** Repite la lectura hasta que el Sitio no pida la verificación. */
  async function readVerified<T>(
    url: string,
    parse: Parse<T>,
    { signal, whenAsked = "wait", verificationMs, notifyAgain = false }: ReadOptions,
  ): Promise<SitioReading<T>> {
    const canVisit = whenAsked === "wait" || whenAsked === "probe";
    if (!canVisit && verification.isNeededEverywhere()) return { status: "verification" };
    for (let attempt = 0; ; attempt++) {
      if (!isUsed()) return { status: "unresponsive" };
      const reading = await untilAborted(readOnce(url, parse, signal), signal);
      if (reading.status !== "verification") return reading;
      // Si la vuelve a pedir recién resuelta, abrir otra ventana sería un bucle.
      const isAskedAgain = attempt > 0 || (whenAsked === "ask" && verification.isJustPassed());
      const prompt = !isAskedAgain && (whenAsked === "wait" || whenAsked === "ask");
      const solved = verification.wait({ prompt, notifyAgain: prompt && notifyAgain });
      if (whenAsked !== "wait") return reading;
      if (!(await isSolvedWithin(solved, verificationMs, signal))) return reading;
    }
  }

  /** Las Descargas que esperan la de un reproductor. */
  let waitingPlayers = 0;

  return {
    /**
     * Lee una página con una función del lector, que falla si no la entiende y puede pedir más
     * datos antes de que se cierre. Mientras falte la verificación no termina, salvo que tenga un
     * límite, y al pasarla empieza de nuevo.
     */
    async read<T>(url: string, parse: Parse<T>, options: ReadOptions): Promise<SitioReading<T>> {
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
     * de un reproductor. Con `null`, la que encontró una lectura, si aún hace falta. Se la pide una vez, por
     * muchos que la esperen. La de uno libre, o apagado, no se espera.
     */
    async waitVerification(url: string | null, signal: AbortSignal): Promise<void> {
      if (!canAsk()) return;
      if (url === null && !verification.isNeeded()) return;
      const solved = verification.wait({ prompt: url !== null, notifyAgain: false, url });
      if (url === null) {
        verification.askOnce();
        return untilAborted(solved, signal);
      }
      waitingPlayers++;
      try {
        await untilAborted(solved, signal);
      } finally {
        waitingPlayers--;
        if (waitingPlayers === 0) verification.drop();
      }
    },
    /** Abre la ventana de verificación, o la trae al frente. No hace nada si no hace falta. */
    openVerification: verification.open,
    /** Ya no se le pide al Usuario: cierra su ventana, y lo que la esperaba se lee otra vez. */
    cancelVerification: verification.cancel,
  };
}

type Parse<T> = (page: OpenPage) => T | Promise<T>;
type Block = "verification" | "unresponsive";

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
