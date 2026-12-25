import { expect, test, vi } from "vitest";
import { createSitioBrowser } from "../browser.ts";
import { createSitioReader } from "../sitio-reader.ts";
import { createJkanimeAdapter } from "./adapter.ts";
import { verificationPage } from "./testing.ts";

test("con varios Episodios que necesitan la verificación, la pide una sola vez y no la espera", async () => {
  const notifyVerification = vi.fn();
  const withPage = vi.fn();
  const adapter = createJkanimeAdapter();
  const { readServidores } = createSitioReader({
    adapter,
    browser: createSitioBrowser({
      isVerificationPage: adapter.isVerificationPage,
      withPage: (url, _signal, use) => {
        withPage(url);
        return use({ ...verificationPage, post: async () => verificationPage });
      },
      openVerificationWindow: () => ({ focus: () => {}, close: () => {} }),
      isAppFocused: () => false,
      notifyVerification,
      onStateChange: () => {},
    }),
    siteUrl: "https://jkanime.net/",
  });

  for (const number of [1, 2, 3]) {
    const { signal } = new AbortController();
    const reading = await readServidores({ sitio: "jkanime", slug: "karin", number }, signal);
    expect(reading).toEqual({ status: "verification" });
  }
  // Con la verificación ya pendiente, no vuelve a cargar el Sitio.
  expect(withPage).toHaveBeenCalledTimes(1);
  expect(notifyVerification).toHaveBeenCalledTimes(1);
});
