import { BrowserWindow } from "electron";
import type { SitioAdapter } from "./adapter.ts";
import { createSitioBrowser, type SitioBrowser } from "./browser.ts";
import { createVerificationNotifier } from "./notification.ts";
import { createSitioReader } from "./sitio-reader.ts";
import { createSitioWindows, openSitioSession } from "./windows.ts";

interface OpenSitioOptions {
  adapter: SitioAdapter;
  /** A dónde se conecta. Es la dirección del Sitio, salvo en los tests. */
  siteUrl: string;
  /** Si es libre ahora, según la API. */
  isLibre(): boolean;
  /** Si está activo ahora. */
  isUsed(): boolean;
  /** Las Descargas que esperan la verificación, como las dice su notificación, o `null` si no hay. */
  getEsperan(): string | null;
  /** Cambió si hace falta la verificación. */
  onStateChange(): void;
}

export type SitioAbierto = ReturnType<typeof openSitio>;

/** Un Sitio listo para leerlo, con su sesión, su Navegador y su verificación. */
export function openSitio({
  adapter,
  siteUrl,
  isLibre,
  isUsed,
  getEsperan,
  onStateChange,
}: OpenSitioOptions) {
  const { sitio, isVerificationPage } = adapter;
  const session = openSitioSession(sitio);
  const browser: SitioBrowser = createSitioBrowser({
    isLibre,
    isUsed,
    ...createSitioWindows({ sitio, siteUrl, session }),
    isVerificationPage,
    isAppFocused: () => BrowserWindow.getFocusedWindow() !== null,
    notifyVerification: createVerificationNotifier({
      sitio,
      isNeeded: () => browser.getState().needsVerification,
      getEsperan,
    }),
    onStateChange,
  });
  return {
    adapter,
    siteUrl,
    session,
    browser,
    reader: createSitioReader({ adapter, browser, siteUrl }),
  };
}
