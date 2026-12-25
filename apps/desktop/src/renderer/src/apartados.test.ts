import { expect, test } from "vitest";
import type { EpisodioApartado } from "../../shared/descargas.ts";
import { apartadoGroups, apartadoInfo } from "./apartados.ts";

const apartado = (slug: string, number: number): EpisodioApartado => ({
  ...{ sitio: "jkanime", slug, title: slug.toUpperCase(), startEpisodio: 1, number },
  cause: { name: "verification" },
});

test("la verificación es un solo grupo para todos, con sus Episodios por Anime", () => {
  const apartados = [apartado("a", 6), apartado("b", 17), apartado("a", 7)];

  expect(apartadoGroups(apartados)).toEqual([
    {
      id: "verification/jkanime",
      title: "jkanime pide una verificación",
      text: "Pásala una vez y siguen solos los 3.",
      action: "verify",
      animes: [
        { sitio: "jkanime", slug: "a", title: "A", startEpisodio: 1, numbers: [6, 7] },
        { sitio: "jkanime", slug: "b", title: "B", startEpisodio: 1, numbers: [17] },
      ],
    },
  ]);
  expect(apartadoGroups([apartado("a", 6)])).toMatchObject([
    { text: "Pásala una vez y sigue solo." },
  ]);
  expect(apartadoGroups([])).toEqual([]);
});

test("de uno solo dice qué espera", () => {
  expect(apartadoInfo({ name: "verification" }, "jkanime")).toEqual({
    title: "Espera la verificación de jkanime",
    text: "Al pasarla baja solo.",
    action: "verify",
  });
});
