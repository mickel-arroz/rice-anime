import { expect } from "@playwright/test";
import { minuteMs } from "@rice-anime/shared";
import { backdateRevision, skipToNextCheck, test } from "./anime-fixtures.ts";
import { coverUrl } from "./fake-animeav1.ts";
import { catchNotifications, notifications, setFocused, verificationPage } from "./fixtures.ts";
import { button } from "./pantalla.ts";
import { agregar, cards, nombres, revisar, seccion } from "./seccion-animes-nuevos.ts";

/* Los Animes nuevos mientras AnimeAV1 no está disponible: los que estrenan en jkanime. */

// La primera Revisión espera a que los Sitios respondan lo que dice cada test.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const down = { status: 503, html: "" };
/** Los que tienen su Episodio 1 en el inicio de jkanime, que se detectan a la vez. */
const [jian, luo, zhen] = [
  "Jian Wangchao 2",
  "Luo Xiaohei Zhanji: Xueqian Pian",
  "Zhen Hun Jie 5th Season",
];

test("con AnimeAV1 caído salen los de jkanime, y al volver no se repiten ni se visita jkanime", async ({
  opened,
}) => {
  const { animeav1, site, window, reopen } = opened;
  animeav1.home = down;
  await revisar(opened);
  await expect(nombres(window)).toHaveText([jian, luo, zhen]);
  await expect(cards(window).first().locator("img")).toHaveAttribute(
    "src",
    "https://cdn.jkdesa.com/assets/images/animes/image/jian-wangchao-2.jpg",
  );
  // Con el inicio basta: no hace falta la página de ninguno.
  const visited = () => site.requests.filter((url) => url !== "/favicon.ico");
  expect(visited()).toEqual(["/"]);

  // AnimeAV1 ya tenía uno de ellos.
  const enAnimeav1 = { id: 9301, slug: "jian-wangchao-2", title: jian, daysAgo: 1 };
  const otro = { id: 9302, slug: "glaciar", title: "Glaciar de Papel", daysAgo: 2 };
  agregar(opened, [
    [enAnimeav1, 1],
    [otro, 1],
  ]);
  backdateRevision(30 * minuteMs);
  const later = await reopen();
  await button(later, "Revisar ahora").click();
  await expect(nombres(later)).toHaveText([luo, zhen, jian, otro.title], { timeout: 30_000 });
  await expect(cards(later).nth(2).locator("img")).toHaveAttribute("src", coverUrl(9301));
  expect(visited()).toEqual(["/"]);
});

test("si jkanime pide la verificación se avisa una vez, y al pasarla salen", async ({ opened }) => {
  const { animeav1, site, api, app, window, jkanimeUrl } = opened;
  animeav1.home = down;
  site.protected = true;
  await catchNotifications(app);
  await setFocused(app, false);
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect(button(window, "Pasar verificación")).toBeVisible({ timeout: 30_000 });
  await restoreClock();
  await expect(seccion(window)).toHaveCount(0);
  const asked = [
    ["Hay que pasar la verificación de jkanime", "Pulsa para abrirla. Después seguimos solos."],
  ];
  await expect.poll(() => notifications(app), { timeout: 10_000 }).toEqual(asked);

  await button(window, "Pasar verificación").click();
  const verification = await verificationPage(app, jkanimeUrl);
  await verification.getByText("Verifique que es un ser humano").click();
  await expect(nombres(window)).toHaveText([jian, luo, zhen], { timeout: 30_000 });
  expect(await notifications(app)).toEqual(asked);
});
