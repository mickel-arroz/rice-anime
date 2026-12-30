import { animeav1, jkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { pasoFinished } from "./paso.ts";

const club = "El Club de Astronomía No Mira las Estrellas";
const siAlguno = "Si alguno sí está en AnimeAV1, ábrelo y elige su Ficha.";

test.each([
  [
    { passed: 9, siguen: [club, "Karin", "Bleach"] },
    "Tus Animes ya usan AnimeAV1",
    `Pasaron 9 de 12, con su Episodio de inicio y su historial. Siguen con jkanime, como antes: ${club} y 2 más. ${siAlguno}`,
  ],
  [
    { passed: 1, siguen: ["Karin"] },
    "Tus Animes ya usan AnimeAV1",
    "Pasó 1 de 2, con su Episodio de inicio y su historial. Sigue con jkanime, como antes: Karin. Si está en AnimeAV1, ábrelo y elige su Ficha.",
  ],
  [
    { passed: 12, siguen: [] },
    "Tus Animes ya usan AnimeAV1",
    "Pasaron los 12, con su Episodio de inicio y su historial.",
  ],
  [
    { passed: 1, siguen: [] },
    "Tus Animes ya usan AnimeAV1",
    "Pasó el que seguías, con su Episodio de inicio y su historial.",
  ],
  // Sin ninguno, lo primero no sería verdad.
  [
    { passed: 0, siguen: ["Karin", "Bleach"] },
    "Tus Animes siguen con jkanime",
    `No pudimos asegurar cuáles son en AnimeAV1, y siguen como antes: Karin y 1 más. ${siAlguno}`,
  ],
])("al terminar el paso cuenta %j", (paso, title, text) => {
  expect(pasoFinished(paso, { desde: [jkanime], hacia: animeav1 })).toEqual({ title, text });
});
