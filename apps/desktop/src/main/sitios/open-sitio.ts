import { BrowserWindow } from "electron";
import type { SitioState } from "../../shared/sitios.ts";
import type { SitioAdapter } from "./adapter.ts";
import { createSitioBrowser } from "./browser.ts";
import { createVerificationNotifier } from "./notification.ts";
import { createSitioReader } from "./sitio-reader.ts";
import { createSitioWindows, openSitioSession } from "./windows.ts";

interface OpenSitioOptions {
  adapter: SitioAdapter;
  /** A dónde se conecta. Es la dirección del Sitio, salvo en los tests. */
  siteUrl: string;
  onStateChange(state: SitioState): void;
}

export type SitioAbierto = ReturnType<typeof openSitio>;

/** Un Sitio listo para leerlo, con su sesión, su Navegador y su verificación. */
export function openSitio({ adapter, siteUrl, onStateChange }: OpenSitioOptions) {
  const { sitio, isVerificationPage } = adapter;
  const session = openSitioSession(sitio);
  const browser = createSitioBrowser({
    ...createSitioWindows({ sitio, siteUrl, session }),
    isVerificationPage,
    isAppFocused: () => BrowserWindow.getFocusedWindow() !== null,
    notifyVerification: createVerificationNotifier(sitio),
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
