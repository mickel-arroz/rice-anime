import { z } from "zod";
import { episodioName } from "../shared/avisos-descargas.ts";
import { type BandejaState, bandejaName } from "../shared/bandeja.ts";
import type { DescargaEnCurso } from "../shared/descargas.ts";
import { createJsonFile } from "./json-file.ts";

/** Lo que se espera, como mucho, a que todo se detenga al salir. */
const stopMs = 3000;

/** Al iniciar la sesión en Linux, el escritorio puede tardar en tener lista la bandeja. */
const trayTries = 30;
const trayRetryMs = 1000;

const noticesSchema = z.object({
  /** Ya se avisó de que, al cerrar la ventana, la app sigue en la bandeja. */
  stillOpen: z.boolean(),
  /** El Usuario ya sabe que su escritorio no tiene bandeja. */
  noTray: z.boolean(),
});

export type TrayIcon = "normal" | "downloading" | "verification";

export interface TrayStatus {
  icon: TrayIcon;
  /** Lo que hace la app: sale al pasar el ratón y arriba del menú. */
  text: string;
}

/** Lo que se puede pedir desde la bandeja. */
export interface TrayActions {
  open(): void;
  sync(): void;
  quit(): void;
}

/** Algo que el sistema va a hacer, y que se puede impedir. */
interface SystemEvent {
  preventDefault(): void;
}

interface LifecycleOptions {
  /** La ventana de la app. */
  window: {
    isVisible(): boolean;
    /** La trae al frente, esté como esté. */
    show(): void;
    /** La deja sin verse. Si no estaba abierta, la abre así. */
    hide(): void;
    /** La deja en la barra de tareas. Si no estaba abierta, la abre así. */
    minimize(): void;
  };
  tray: {
    /** Si el escritorio muestra iconos de bandeja. En Linux depende de cuál sea, y puede cambiar. */
    isSupported(): Promise<boolean>;
    /** Pone el icono, o lo cambia si ya estaba. */
    show(status: TrayStatus, actions: TrayActions): void;
    remove(): void;
  };
  /** Donde se recuerda qué avisos ya se dieron. */
  file: string;
  /** El nombre corto del sistema: "Windows". */
  system: string;
  notify(title: string, body: string, onClick: () => void): void;
  /** Lo que se está haciendo. Sus cambios van a `activityChanged`. */
  getActivity(): { needsVerification: boolean; current: DescargaEnCurso | null };
  /** Hace una Sincronización. */
  sync(): Promise<unknown>;
  /** Detiene la Revisión, la Sincronización y las Descargas, para seguir la próxima vez. */
  stop(): Promise<unknown>;
  /**
   * Cierra la app, y con `reopen` la vuelve a abrir. Con `install`, además, instala antes la versión
   * nueva. Ya no se impide.
   */
  exit(more: { reopen: boolean; install: boolean }): void;
}

/**
 * El ciclo de vida de la app: vive en la bandeja, con su ventana o sin ella, hasta que se pide salir.
 * No conoce Electron.
 */
export function createLifecycle(options: LifecycleOptions) {
  const { window, tray, system, notify, getActivity } = options;
  const notices = createJsonFile(options.file, noticesSchema, { stillOpen: false, noTray: false });
  let phase: "running" | "stopping" | "stopped" = "running";
  /** Lo que muestra el icono, o `null` si no hay. */
  let shown: TrayStatus | null = null;
  /** La arrancó el sistema, y todavía nadie la ha abierto. */
  let isUntouched = false;
  /** Se pidió abrir la app cuando ya se estaba deteniendo. */
  let isReopening = false;
  /** El Usuario pidió reiniciar para actualizar. */
  let isInstalling = false;

  const actions: TrayActions = {
    open: showWindow,
    sync: () => {
      options.sync().catch((error: unknown) => console.error("No se pudo sincronizar:", error));
    },
    quit,
  };

  function showWindow() {
    // Lo que se detuvo no vuelve a empezar: hace falta otra instancia.
    if (phase === "stopping") isReopening = true;
    if (phase !== "running") return;
    isUntouched = false;
    window.show();
  }

  function showStatus() {
    const next = statusOf(getActivity());
    if (shown?.icon === next.icon && shown.text === next.text) return;
    shown = next;
    tray.show(next, actions);
  }

  /** Pone o quita el icono, según lo que admita ahora el escritorio. Devuelve si está. */
  async function checkTray() {
    const isSupported = await tray.isSupported();
    if (phase !== "running") return false;
    if (isSupported) showStatus();
    else if (shown) {
      shown = null;
      tray.remove();
    }
    return isSupported;
  }

  /** Espera a que aparezca la bandeja. Si no aparece, deja la ventana a mano. */
  async function waitForTray() {
    try {
      for (let tries = 0; tries < trayTries; tries++) {
        if ((await checkTray()) || phase !== "running") return;
        await new Promise((resolve) => setTimeout(resolve, trayRetryMs));
      }
    } catch (error) {
      console.error("No se pudo poner el icono de la bandeja:", error);
    }
    if (phase === "running" && isUntouched) window.minimize();
  }

  function markNotice(name: keyof z.infer<typeof noticesSchema>) {
    try {
      notices.set({ ...notices.get(), [name]: true });
    } catch (error) {
      // Como mucho, se repite la próxima vez que se abra la app.
      console.error("No se pudo recordar un aviso:", error);
    }
  }

  async function quit() {
    if (phase !== "running") return;
    phase = "stopping";
    const { promise: tooLate, resolve } = Promise.withResolvers<void>();
    const timer = setTimeout(resolve, stopMs);
    try {
      await Promise.race([options.stop(), tooLate]);
    } catch (error) {
      console.error("Algo no se detuvo bien al salir:", error);
    }
    clearTimeout(timer);
    phase = "stopped";
    if (shown) tray.remove();
    shown = null;
    options.exit({ reopen: isReopening || isInstalling, install: isInstalling });
  }

  function quitting(event: SystemEvent) {
    if (phase === "stopped") return;
    event.preventDefault();
    quit();
  }

  return {
    showWindow,

    /** Se pulsó el icono del Dock. Que se vea otra ventana, como la de la verificación, no basta. */
    activated() {
      if (!window.isVisible()) showWindow();
    },

    /**
     * Abre la app. Con `isHidden`, porque la arrancó el sistema, la ventana no se ve; la bandeja se
     * espera aparte, para que mientras tanto la app ya se pueda abrir.
     */
    async start({ isHidden }: { isHidden: boolean }) {
      if (!isHidden) {
        showWindow();
        await checkTray();
        return;
      }
      isUntouched = true;
      // Se crea, aunque no se vea: Windows solo avisa a las ventanas de que se apaga la computadora.
      window.hide();
      void waitForTray();
    },

    /** Cambió lo que se está haciendo. */
    activityChanged() {
      if (shown) showStatus();
    },

    /** Se va a cerrar la ventana. Sigue en la bandeja o, si no hay, minimizada; salvo al salir. */
    async windowClosing(event: SystemEvent) {
      if (phase !== "running") return;
      event.preventDefault();
      const hasTray = await checkTray();
      if (phase !== "running") return;
      if (!hasTray) return window.minimize();
      window.hide();
      if (notices.get().stillOpen) return;
      markNotice("stillOpen");
      notify(
        "rice-anime sigue abierta",
        `Revisa y descarga desde ${bandejaName(system)}. Para cerrarla del todo, usa Salir en su icono.`,
        showWindow,
      );
    },

    /**
     * Lo mismo que salir y, con todo detenido, instala la versión nueva y vuelve a abrir la app. Al
     * revés, el instalador se encontraría la app abierta y la cortaría.
     */
    quitAndInstall() {
      isInstalling = true;
      quit();
    },

    /** La app va a cerrarse: antes se detiene todo, y después se cierra sola. */
    quitting,

    /** Se apaga la computadora. No se instala nada: el apagado lo cortaría a medias. */
    shuttingDown(event: SystemEvent) {
      isInstalling = false;
      quitting(event);
    },

    async getBandeja(): Promise<BandejaState> {
      const isSupported = await checkTray();
      return { isSupported, isNoticePending: !isSupported && !notices.get().noTray };
    },

    /** El Usuario ya leyó que su escritorio no tiene bandeja. */
    async dismissBandejaNotice() {
      markNotice("noTray");
    },
  };
}

/** Lo que muestra el icono. Con la cola parada no se está bajando nada. */
function statusOf({
  needsVerification,
  current,
}: ReturnType<LifecycleOptions["getActivity"]>): TrayStatus {
  if (needsVerification) return { icon: "verification", text: "jkanime pide una verificación" };
  if (current && current.stage.name !== "waiting") {
    return { icon: "downloading", text: `Bajando ${episodioName(current)}` };
  }
  return { icon: "normal", text: "rice-anime" };
}
