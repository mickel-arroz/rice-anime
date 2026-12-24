import { expect, test, vi } from "vitest";
import { createJkanimeBrowser } from "./browser.ts";
import { createEpisodioReader } from "./episodio.ts";
import { verificationPage } from "./testing.ts";

test("con varios Episodios esperando la verificación, notifica una sola vez", async () => {
  const notifyVerification = vi.fn();
  const withPage = vi.fn();
  const read = createEpisodioReader({
    browser: createJkanimeBrowser({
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
    const controller = new AbortController();
    const reading = read({ slug: "karin", number }, controller.signal);
    await new Promise((resolve) => setImmediate(resolve));
    controller.abort();
    expect(await reading).toEqual({ status: "cancelled" });
  }
  expect(withPage).toHaveBeenCalledTimes(3);
  expect(notifyVerification).toHaveBeenCalledTimes(1);
});
