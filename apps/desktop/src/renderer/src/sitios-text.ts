import type { Sitio } from "@rice-anime/shared";

const list = new Intl.ListFormat("es");

/** Varias cosas en una frase: "A, B y C". */
export const listText = (all: string[]) => list.format(all);

/** Los nombres de unos Sitios: "AnimeAV1 y jkanime". */
export const namesText = (sitios: readonly Pick<Sitio, "name">[]) =>
  listText(sitios.map(({ name }) => name));

/** Lo que se dice de un Sitio, detrás de su nombre, y lo mismo si es de varios. */
export interface Dicho {
  one: string;
  many: string;
}

/** Qué le pasa a cada Sitio, con los que comparten lo mismo juntos: "A y B no responden", "C cambió su página". */
export const whatHappens = <Found extends string>(
  all: readonly { sitio: Pick<Sitio, "name">; found: Found }[],
  dichos: Record<Found, Dicho>,
) =>
  [...Map.groupBy(all, ({ found }) => found)].map(
    ([found, same]) =>
      `${namesText(same.map(({ sitio }) => sitio))} ${dichos[found][same.length === 1 ? "one" : "many"]}`,
  );
