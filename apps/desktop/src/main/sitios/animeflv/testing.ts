import { readFileSync } from "node:fs";
import { join } from "node:path";

export const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

/** Los datos de sus Episodios, como los trae la página de un Anime: del último al primero. */
const episodesOf = (slug: string, numbers: number[]) =>
  JSON.stringify(
    [...numbers]
      .sort((a, b) => b - a)
      .map((number, index) => [
        number,
        9000 - index,
        `https://animeflv.at/ver/${slug}-${number}/`,
        "https://animeflv.at/wp-content/uploads/2026/12/4503-260x225.jpg",
      ]),
  );

/** La página de un Anime, con esos Episodios. Es la de Spirit Circle, con su título, o el que se diga. */
export const animePage = (
  numbers: number[],
  { slug = "spirit-circle", title = "Spirit Circle" } = {},
) =>
  fixture("anime-corto.html")
    .replace(/var episodes = .*;/, () => `var episodes = ${episodesOf(slug, numbers)};`)
    .replaceAll("spirit-circle", slug)
    .replaceAll("Spirit Circle", () => title);

/** La página de un Episodio, con esos reproductores, por el nombre de su Servidor. */
export const episodioPage = (players: Record<string, string>) => {
  const videos = Object.entries(players).map(([title, code]) => ({
    ...{ server: title.toLowerCase(), title, code },
  }));
  return fixture("episodio.html").replace(
    /var videos = .*;/,
    () => `var videos = ${JSON.stringify(videos)};`,
  );
};
