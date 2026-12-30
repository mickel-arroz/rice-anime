import type { Page } from "./adapter.ts";

export interface VerificationWindowEvents {
  /** Cada página que termina de cargar en la ventana, empezando por el reto. */
  onPage(page: Page): void;
  onFailed(): void;
  /** Se cerró, la haya cerrado el Usuario o la app. */
  onClosed(): void;
}

export interface VerificationWindow {
  focus(): void;
  close(): void;
}

export interface VerificationOptions {
  /** ¿Es el reto, en vez de lo que se le pidió al Sitio? */
  isVerificationPage(page: Page): boolean;
  /**
   * Abre el Sitio en una ventana visible, para que el Usuario resuelva el reto a mano. Con `url`, esa
   * página; si no, la de inicio.
   */
  openVerificationWindow(events: VerificationWindowEvents, url: string | null): VerificationWindow;
  isAppFocused(): boolean;
  /** Notificación del sistema: hay que pasar la verificación. */
  notifyVerification(onClick: () => void): void;
}

interface WaitOptions {
  prompt: boolean;
  notifyAgain: boolean;
  url?: string | null;
}

interface Pending extends PromiseWithResolvers<void> {
  /** La única página que la pide, o `null` si es todo el Sitio. */
  url: string | null;
  /** Ya se le pidió al Usuario. Si no, solo la encontró quien no la necesitaba. */
  isAsked: boolean;
}

/**
 * La Verificación anti-bots, una sola para todas las lecturas. Nunca intenta resolverla: le muestra
 * el reto al Usuario y espera.
 */
export function createVerification(
  {
    isVerificationPage,
    openVerificationWindow,
    isAppFocused,
    notifyVerification,
  }: VerificationOptions,
  onChange: () => void,
) {
  /** Mientras hace falta la verificación, lo que esperan las lecturas pendientes. */
  let pending: Pending | null = null;
  /** Se acaba de pasar, y ninguna página se ha leído todavía: si la piden otra vez, no sirvió. */
  let isJustPassed = false;
  let window: VerificationWindow | null = null;

  const close = () => window?.close();

  const open = () => {
    if (!pending) return;
    if (window) return window.focus();
    window = openVerificationWindow(
      {
        onPage: (page) => {
          if (!isVerificationPage(page)) finish();
        },
        // Las lecturas pendientes vuelven a probar y cuentan ellas mismas que el Sitio no responde.
        onFailed: finish,
        onClosed: () => {
          window = null;
        },
      },
      pending.url,
    );
  };

  /** Ya no hace falta: suelta las lecturas pendientes. */
  const finish = () => {
    close();
    if (!pending) return;
    const { resolve } = pending;
    pending = null;
    isJustPassed = true;
    onChange();
    resolve();
  };

  /** Se la pide al Usuario: con la app delante, en una ventana. */
  const ask = () => {
    if (pending) pending.isAsked = true;
    if (isAppFocused()) open();
    else notifyVerification(open);
  };

  /** Deja de pedirla sin que se haya pasado. */
  const cancel = () => {
    finish();
    isJustPassed = false;
  };

  return {
    isNeeded: () => pending !== null,
    /** La piden todas las páginas, y no solo una. */
    isNeededEverywhere: () => pending !== null && pending.url === null,
    isJustPassed: () => isJustPassed,
    /**
     * Anota que hace falta y devuelve la espera. Con `prompt`, la primera lectura que la encuentra
     * abre la ventana o, si la app está en segundo plano, notifica. Si ya hacía falta, el Usuario
     * tiene el botón "Pasar verificación": solo con `notifyAgain`, y en segundo plano, se le insiste.
     * Con `url`, la pide solo esa página.
     */
    wait({ prompt, notifyAgain, url = null }: WaitOptions): Promise<void> {
      if (pending) {
        if (url === null && pending.url !== null) {
          pending.url = null;
          onChange();
        }
        if (notifyAgain && !isAppFocused()) notifyVerification(open);
        return pending.promise;
      }
      pending = { ...Promise.withResolvers<void>(), url, isAsked: false };
      const { promise } = pending;
      onChange();
      if (prompt) ask();
      return promise;
    },
    /** La pide si nadie lo había hecho. Recién pasada no: pedirla otra vez sería un bucle. */
    askOnce: () => {
      if (pending && !pending.isAsked && !isJustPassed) ask();
    },
    open,
    /** Una página se leyó bien. No dice nada de otra que la pida por su cuenta. */
    pageRead: () => {
      if (!pending) isJustPassed = false;
      else if (pending.url === null) finish();
    },
    /** Ya nadie espera la de una página concreta. */
    drop: () => {
      if (pending?.url) cancel();
    },
    cancel,
  };
}
