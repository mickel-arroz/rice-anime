import { appProtocol } from "@rice-anime/shared";
import type { App } from "electron";
import { hasHiddenArg, hiddenArg } from "./autostart.ts";

/** Los eventos de la app de Electron por los que llega un enlace. */
interface AppLinkEvents {
  on(event: "second-instance", listener: (event: unknown, argv: string[]) => void): unknown;
  on(
    event: "open-url",
    listener: (event: { preventDefault(): void }, url: string) => void,
  ): unknown;
}

interface AppLinksOptions {
  app: AppLinkEvents;
  /** Argumentos con los que arrancó esta instancia. */
  argv: string[];
  /** El sistema abrió la app con un enlace, o la volvió a abrir sin ninguno. */
  onOpen: (link: string | undefined) => void;
}

/**
 * Recibe los enlaces `rice-anime://`, abran la app o la encuentren abierta. Hay que llamarla antes
 * de que Electron esté listo, o en macOS se pierde el enlace que abrió la app.
 */
export function receiveAppLinks({ app, argv, onOpen }: AppLinksOptions) {
  // macOS
  app.on("open-url", (event, url) => {
    event.preventDefault();
    onOpen(url);
  });
  // Windows y Linux
  app.on("second-instance", (_event, secondArgv) => {
    const link = findLink(secondArgv);
    // La arrancó el sistema con la app ya abierta: nadie pidió verla.
    if (link || !hasHiddenArg(secondArgv)) onOpen(link);
  });
  const link = findLink(argv);
  if (link) onOpen(link);
}

const isLink = (arg: string) => arg.startsWith(`${appProtocol}://`);
const findLink = (argv: string[]) => argv.find(isLink);

/** Los argumentos para volver a abrirla a la vista, sin repetir el enlace con el que se abrió. */
export const reopenArgs = ([, ...args]: string[]) =>
  args.filter((arg) => arg !== hiddenArg && !isLink(arg));

/**
 * Si el sistema puede abrir esta app con un enlace `rice-anime://`. Sin empaquetar solo se puede en
 * Windows: macOS y Linux los asocian a una app instalada.
 */
export const canReceiveAppLinks = (isPackaged: boolean, platform: NodeJS.Platform) =>
  isPackaged || platform === "win32";

/** Pide al sistema que abra con esta app los enlaces `rice-anime://`. */
export function registerAppProtocol(app: App, platform: NodeJS.Platform) {
  if (!canReceiveAppLinks(app.isPackaged, platform)) return;
  if (app.isPackaged) app.setAsDefaultProtocolClient(appProtocol);
  else {
    // En desarrollo el ejecutable es el de Electron, que necesita la carpeta de la app.
    app.setAsDefaultProtocolClient(appProtocol, process.execPath, [app.getAppPath()]);
  }
}
