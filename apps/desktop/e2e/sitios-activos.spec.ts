import { writeFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import type { FichasDeAnime } from "@rice-anime/shared";
import { test as conSesion, readElsewhere } from "./anime-fixtures.ts";
import { busqueda } from "./fake-animeav1.ts";
import { fakeApi } from "./fake-api.ts";
import { catchLinks, focusLater, home, test, visibleWindows } from "./fixtures.ts";
import { button, recorrido, results, search, strip } from "./pantalla.ts";

/** Los que usa la app ahora. */
const activosDe = (window: Page) =>
  window.evaluate(async () => {
    const { riceAnime } = globalThis as unknown as {
      riceAnime: { getSitiosActivos(): Promise<{ id: string }[]> };
    };
    return (await riceAnime.getSitiosActivos()).map(({ id }) => id);
  });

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
    expect(await activosDe(opened.window)).toEqual(["jkanime", "animeav1"]);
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

conSesion.describe("si la API cambia la lista", () => {
  conSesion.use({ searchedAtOpen: false });
  const soloJkanime = [
    // Uno que esta versión no conoce.
    { id: "nuevo", isLibre: true },
    { id: "jkanime", isLibre: false },
  ];

  conSesion("se aplica con la app abierta, también a la búsqueda que se ve", async ({ opened }) => {
    const { api, app, window, animeav1 } = opened;
    animeav1.result = busqueda(1);
    await search(window, "one piece");
    await expect(results(window)).toHaveCount(1);
    await expect(recorrido(window)).toHaveCount(2);

    api.sitiosActivos = soloJkanime;
    const before = api.requests.length;
    await focusLater(app);
    await expect(recorrido(window)).toHaveCount(1);
    await expect(recorrido(window)).toContainText("jkanime");
    await expect(results(window)).toHaveCount(22);
    // Vino en la comprobación de siempre.
    expect(api.requests.slice(before)).toContain("PUT /dispositivo");
    expect(await activosDe(window)).toEqual(["jkanime"]);
  });

  conSesion("si un Sitio pasa a ser libre, ya no ofrece su verificación", async ({ opened }) => {
    const { api, app, window, animeav1, site } = opened;
    animeav1.home = { status: 503, html: "" };
    animeav1.result = animeav1.home;
    site.protected = true;
    await search(window, "one piece");
    await expect(strip(window)).toContainText("jkanime pide una verificación");
    await expect(button(window, "Pasar verificación").first()).toBeVisible();
    await expect.poll(() => visibleWindows(app)).toBe(2);

    api.sitiosActivos = [
      { id: "animeav1", isLibre: true },
      { id: "jkanime", isLibre: true },
    ];
    await focusLater(app);
    await expect(button(window, "Pasar verificación")).toHaveCount(0);
    await expect(strip(window)).not.toContainText("verificación");
    await expect.poll(() => visibleWindows(app)).toBe(1);
  });

  conSesion("sin conexión usa la última, y si está dañada abre igual", async ({ opened }, info) => {
    const { api, app, window } = opened;
    api.sitiosActivos = soloJkanime;
    await focusLater(app);
    await expect.poll(() => activosDe(window)).toEqual(["jkanime"]);

    api.offline = true;
    const reopened = await opened.reopen();
    expect(await activosDe(reopened)).toEqual(["jkanime"]);

    api.offline = false;
    api.sitiosActivos = [];
    await writeFile(info.outputPath("user-data", "sitios-activos.json"), '[{"id":');
    const repaired = await opened.reopen();
    await expect(home(repaired)).toBeVisible();
    expect(await activosDe(repaired)).toEqual(["animeav1", "jkanime"]);
  });
});
