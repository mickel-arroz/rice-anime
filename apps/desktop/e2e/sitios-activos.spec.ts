import { expect } from "@playwright/test";
import type { FichasDeAnime } from "@rice-anime/shared";
import { test as conSesion, readElsewhere } from "./anime-fixtures.ts";
import { fakeApi } from "./fake-api.ts";
import { catchLinks, test } from "./fixtures.ts";

test("la pantalla de entrada nombra los Sitios activos, por prioridad", async ({
  openApp,
  startApi,
}) => {
  const apiUrl = await startApi(fakeApi().listener);
  const intro = async (options?: Parameters<typeof openApp>[1]) => {
    const app = await openApp(apiUrl, options);
    const window = await app.firstWindow();
    const text = window.getByText("Sigue los Animes que estás viendo");
    return { app, text };
  };

  const real = await intro();
  await expect(real.text).toContainText("desde AnimeAV1 o jkanime.");
  await real.app.close();
  const otra = await intro({ activos: ["jkanime"] });
  await expect(otra.text).toContainText("desde jkanime.");
});

conSesion.describe("con otra lista de activos", () => {
  conSesion.use({ activos: ["jkanime", "animeav1"], searchedAtOpen: false });

  conSesion("la usan la API y la app", async ({ opened }) => {
    await readElsewhere(opened, {
      ...{ sitio: "animeav1", slug: "one-piece", title: "One Piece" },
      episodios: [{ number: 1 }],
    });

    const anime: FichasDeAnime = await opened.otherDispositivo(
      "GET",
      "/fichas/animeav1/one-piece/anime",
    );
    expect(anime.sitios.map(({ sitio }) => sitio)).toEqual(["jkanime", "animeav1"]);
    const activos = await opened.window.evaluate(() =>
      (
        globalThis as unknown as { riceAnime: { getSitiosActivos(): Promise<{ id: string }[]> } }
      ).riceAnime.getSitiosActivos(),
    );
    expect(activos.map(({ id }) => id)).toEqual(["jkanime", "animeav1"]);
  });
});

conSesion.describe("con un Sitio apagado", () => {
  conSesion.use({ activos: ["animeav1"], searchedAtOpen: false });

  conSesion("lo que hay guardado de él se ve y se abre igual", async ({ opened }) => {
    const { app, window } = opened;
    const pages = await catchLinks(app);
    const slug = "one-piece";
    const width = await window.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image.naturalWidth;
    }, "https://cdn.jkdesa.com/assets/images/animes/image/one-piece.jpg");
    expect(width).toBe(1);

    await window.evaluate(
      async (ficha) => {
        const { riceAnime } = globalThis as unknown as {
          riceAnime: { openEnSitio(ficha: object, number: number | null): Promise<void> };
        };
        await riceAnime.openEnSitio(ficha, null);
        await riceAnime.openEnSitio(ficha, 3);
      },
      { sitio: "jkanime", slug },
    );
    await expect
      .poll(pages)
      .toEqual(["https://jkanime.net/one-piece/", "https://jkanime.net/one-piece/3/"]);
  });
});
