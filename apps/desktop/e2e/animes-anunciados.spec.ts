import { expect } from "@playwright/test";
import { minuteMs } from "@rice-anime/shared";
import { backdateRevision, test } from "./anime-fixtures.ts";
import { button } from "./pantalla.ts";
import { agregar, nombres, revisar, seccion } from "./seccion-animes-nuevos.ts";

/* Los Animes que AnimeAV1 añade semanas antes de que tengan su primer Episodio. */

// La primera Revisión espera a que AnimeAV1 tenga lo que dice cada test.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const glaciar = { id: 9201, slug: "glaciar", title: "Glaciar de Papel", daysAgo: 30 };
const orquesta = { id: 9202, slug: "orquesta", title: "La Orquesta Hundida", daysAgo: 40 };
const veterano = { id: 9203, slug: "veterano", title: "El Veterano", daysAgo: 60 };

test("uno anunciado hace semanas sale cuando tiene su primer Episodio, siga o no en la lista", async ({
  opened,
}) => {
  const { animeav1, window, reopen } = opened;
  agregar(opened, [
    [glaciar, 0],
    [orquesta, 0],
  ]);
  await revisar(opened);
  expect(animeav1.requests).toContain("/media/glaciar");
  expect(animeav1.requests).toContain("/media/orquesta");
  await expect(seccion(window)).toHaveCount(0);

  // El de la lista ya lo tiene en su Ficha. El otro salió de ella, y está en los Últimos agregados.
  agregar(opened, [[glaciar, 1]], [{ anime: orquesta, number: 1, hoursAgo: 1 }]);
  backdateRevision(30 * minuteMs);
  const later = await reopen();
  await button(later, "Revisar ahora").click();
  await expect(nombres(later)).toHaveText([glaciar.title, orquesta.title], { timeout: 30_000 });

  await button(later, glaciar.title).click();
  await expect(later.getByRole("dialog", { name: glaciar.title })).toContainText("1 Episodio");
});

test("visto por primera vez con su primer Episodio recién publicado sale, y uno viejo que sigue en emisión no", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  agregar(
    opened,
    [
      [glaciar, 1],
      [veterano, 9],
    ],
    [
      { anime: glaciar, number: 1, hoursAgo: 2 },
      { anime: veterano, number: 9, hoursAgo: 3 },
    ],
  );
  await revisar(opened);

  await expect(nombres(window)).toHaveText([glaciar.title]);
  // Del 9 no se sabe si es el primero hasta leer su Ficha. Del 1, sí: se lee por su estado, una vez.
  expect(animeav1.requests).toContain("/media/veterano");
  expect(animeav1.requests.filter((url) => url === "/media/glaciar")).toHaveLength(1);
});
