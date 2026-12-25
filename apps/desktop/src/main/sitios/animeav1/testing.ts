import { readFileSync } from "node:fs";
import { join } from "node:path";

export const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

/** Los números de Episodio, del 1 a ese. */
export const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);

/** La página de un Anime, con esos Episodios. Es la de Frieren, o la del fixture que se diga. */
export const animePage = (numbers: number[], name = "anime-corto.html") => {
  const episodes = numbers.map((number, index) => `{id:${5000 + index},number:${number}}`);
  return fixture(name).replace(/episodes:\[.*?\]/, `episodes:[${episodes}]`);
};
