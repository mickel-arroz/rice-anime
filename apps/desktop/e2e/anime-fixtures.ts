import { text } from "node:stream/consumers";
import { expect, type Page } from "@playwright/test";
import { answerImages, fakeJkanime, results, search } from "./fake-jkanime.ts";
import { test as base, home } from "./fixtures.ts";

type AppFixtures = Pick<
  Parameters<Parameters<typeof base>[2]>[0],
  "openApp" | "startApi" | "startRealApi" | "seedSession"
>;

/** La app con sesión en la API de verdad, y un jkanime falso, con una búsqueda ya hecha. */
async function open({ openApp, startApi, startRealApi, seedSession }: AppFixtures) {
  const site = fakeJkanime();
  const jkanimeUrl = `${await startApi(site.listener)}/`;
  const sessionToken = await seedSession();
  // Un intermediario, para poder cortar la conexión con la API.
  const realUrl = await startRealApi();
  const api = {
    offline: false,
    /** Peticiones que la API responde con un error, como "PUT /seguimientos". */
    failing: null as string | null,
    /** Retiene la respuesta de las que fallan hasta que se cumpla. */
    held: Promise.resolve(),
  };
  const apiUrl = await startApi(async (request, response) => {
    if (api.offline) return response.destroy();
    const { host: _, connection: __, "content-length": ___, ...headers } = request.headers;
    const { method = "GET", url = "/" } = request;
    if (api.failing && `${method} ${url}`.startsWith(api.failing)) {
      await api.held;
      return response.writeHead(500).end();
    }
    const body = method === "GET" ? null : await text(request);
    try {
      const init = { method, headers: headers as Record<string, string>, body };
      const answer = await fetch(new URL(url, realUrl), init);
      response.writeHead(answer.status, { "content-type": "application/json" });
      response.end(await answer.text());
    } catch {
      // Al terminar el test, la API se cierra antes que la app.
      response.destroy();
    }
  });
  const app = await openApp(apiUrl, { sessionToken, jkanimeUrl });
  const window = await app.firstWindow();
  await answerImages(window);
  await expect(home(window)).toBeVisible();
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(22);
  /** Cierra la app y la vuelve a abrir, con la sesión que ya tenía. */
  const reopen = async () => {
    await app.close();
    const reopened = await (await openApp(apiUrl, { jkanimeUrl })).firstWindow();
    await answerImages(reopened);
    return reopened;
  };
  return { site, api, app, window, jkanimeUrl, reopen };
}

export const test = base.extend<{ opened: Awaited<ReturnType<typeof open>> }>({
  opened: async ({ openApp, startApi, startRealApi, seedSession }, use) => {
    await use(await open({ openApp, startApi, startRealApi, seedSession }));
  },
});

export const card = (window: Page) =>
  window.getByRole("button", { name: "One Piece", exact: true });
export const panel = (window: Page) => window.getByRole("dialog", { name: "One Piece" });
export const episodios = (window: Page) => panel(window).getByRole("listitem");
