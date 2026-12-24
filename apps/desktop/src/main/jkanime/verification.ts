import { isVerificationPage, type Page } from "./reader.ts";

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
  /** Abre jkanime en una ventana visible, para que el Usuario resuelva el reto a mano. */
  openVerificationWindow(events: VerificationWindowEvents): VerificationWindow;
  isAppFocused(): boolean;
  /** Notificación del sistema: hay que pasar la verificación. */
  notifyVerification(onClick: () => void): void;
}

/**
 * La Verificación anti-bots, una sola para todas las lecturas. Nunca intenta resolverla: le muestra
 * el reto al Usuario y espera.
 */
export function createVerification(
  { openVerificationWindow, isAppFocused, notifyVerification }: VerificationOptions,
  onChange: () => void,
) {
  /** Mientras hace falta la verificación, lo que esperan las lecturas pendientes. */
  let pending: PromiseWithResolvers<void> | null = null;
  let window: VerificationWindow | null = null;

  const close = () => window?.close();

  const open = () => {
    if (!pending) return;
    if (window) return window.focus();
    window = openVerificationWindow({
      onPage: (page) => {
        if (!isVerificationPage(page)) finish();
      },
      // Las lecturas pendientes vuelven a probar y cuentan ellas mismas que jkanime no responde.
      onFailed: finish,
      onClosed: () => {
        window = null;
      },
    });
  };

  /** Ya no hace falta: suelta las lecturas pendientes. */
  const finish = () => {
    close();
    if (!pending) return;
    const { resolve } = pending;
    pending = null;
    onChange();
    resolve();
  };

  return {
    isNeeded: () => pending !== null,
    /**
     * Anota que hace falta y devuelve la espera. Con `prompt`, la primera lectura que la encuentra
     * abre la ventana o, si la app está en segundo plano, notifica. Si ya hacía falta, el Usuario
     * tiene el botón "Pasar verificación": solo con `notifyAgain`, y en segundo plano, se le insiste.
     */
    wait({ prompt, notifyAgain }: { prompt: boolean; notifyAgain: boolean }): Promise<void> {
      if (pending) {
        if (notifyAgain && !isAppFocused()) notifyVerification(open);
        return pending.promise;
      }
      pending = Promise.withResolvers();
      const { promise } = pending;
      onChange();
      if (prompt) {
        if (isAppFocused()) open();
        else notifyVerification(open);
      }
      return promise;
    },
    open,
    finish,
  };
}
