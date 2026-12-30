import { jkanime } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import { createSitioBrowser } from "../browser.ts";
import { createSitioReader } from "../sitio-reader.ts";
import { createJkanimeAdapter } from "./adapter.ts";
import { verificationPage } from "./testing.ts";

test("con varios Episodios que necesitan la verificación no la espera, y se le pide una sola vez al Usuario", async () => {
  const notifyVerification = vi.fn();
  const withPage = vi.fn();
  const adapter = createJkanimeAdapter();
  const browser = createSitioBrowser({
    sitio: jkanime,
    isVerificationPage: adapter.isVerificationPage,
    withPage: (url, _signal, use) => {
      withPage(url);
      return use({ ...verificationPage, post: async () => verificationPage });
    },
    openVerificationWindow: () => ({ focus: () => {}, close: () => {} }),
    isAppFocused: () => false,
    notifyVerification,
    onStateChange: () => {},
  });
  const siteUrl = "https://jkanime.net/";
  const { readServidores } = createSitioReader({ adapter, browser, siteUrl });

  for (const number of [1, 2, 3]) {
    const { signal } = new AbortController();
    const reading = await readServidores({ sitio: "jkanime", slug: "karin", number }, signal);
    expect(reading).toEqual({ status: "verification" });
  }
  // Con la verificación ya pendiente, no vuelve a cargar el Sitio.
  expect(withPage).toHaveBeenCalledTimes(1);
  // Leer no molesta: se le pide si algún Episodio se queda esperándola.
  expect(notifyVerification).not.toHaveBeenCalled();
  const waiting = new AbortController();
  for (const _episodio of [1, 2, 3]) {
    browser.waitVerification(null, waiting.signal).catch(() => {});
  }
  expect(notifyVerification).toHaveBeenCalledTimes(1);
});
