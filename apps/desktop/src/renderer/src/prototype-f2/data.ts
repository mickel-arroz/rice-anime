// PROTOTIPO. Animes inventados; las imágenes se dibujan en `Poster`.
export interface Anime {
  slug: string;
  title: string;
  description: string;
  /** Números tal como los publica jkanime; pueden tener decimales. */
  episodes: number[];
  detected: string;
}

const range = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const withSpecials = (last: number, ...specials: number[]) =>
  [...range(last), ...specials].sort((a, b) => a - b);

export const animes: Anime[] = [
  {
    slug: "faro-de-sal",
    title: "Faro de Sal",
    description:
      "La última farera de una costa sin barcos recibe una carta firmada por ella misma, fechada diez años después. Para responderla tiene que encender una luz que nadie ha visto en décadas.",
    episodes: withSpecials(12, 6.5),
    detected: "hoy, 14:20",
  },
  {
    slug: "kitsune-express",
    title: "Kitsune Express: Entregas de Medianoche",
    description:
      "Una mensajera mitad zorro reparte paquetes entre el mundo de los vivos y el de los espíritus, siempre con tres minutos de retraso.",
    episodes: range(8),
    detected: "hoy, 14:20",
  },
  {
    slug: "los-mil-mares",
    title: "Los Mil Mares",
    description:
      "Una tripulación de cartógrafos navega un océano que cambia de forma cada noche. Llevan más de mil Episodios intentando dibujarlo entero.",
    episodes: withSpecials(1124, 590.5, 1122.5),
    detected: "ayer, 22:05",
  },
  {
    slug: "club-de-astronomia",
    title: "El Club de Astronomía No Mira las Estrellas",
    description:
      "Cinco estudiantes mantienen vivo un club sin telescopio, sin profesor y sin la menor idea de astronomía.",
    episodes: range(24),
    detected: "20 dic, 09:11",
  },
  {
    slug: "acero-y-ciruelo",
    title: "Acero y Ciruelo",
    description:
      "Un herrero retirado acepta forjar una última espada para la hija del hombre que lo venció.",
    episodes: withSpecials(17, 13.5),
    detected: "hoy, 10:02",
  },
  {
    slug: "taller-de-gigantes",
    title: "Taller de Gigantes",
    description:
      "En un taller de barrio reparan robots de cincuenta metros. El presupuesto nunca alcanza y el dueño nunca lo admite.",
    episodes: range(5),
    detected: "hoy, 10:02",
  },
  {
    slug: "sopa-para-el-rey-demonio",
    title: "Sopa para el Rey Demonio que Solo Quería Cenar Tranquilo 2nd Season",
    description:
      "El cocinero del castillo descubre que la paz entre los reinos depende de que nadie interrumpa la cena.",
    episodes: range(3),
    detected: "ayer, 18:40",
  },
  {
    slug: "invierno-en-el-anden-7",
    title: "Invierno en el Andén 7",
    description:
      "Dos desconocidos esperan el mismo tren todos los días. El tren dejó de pasar hace un año.",
    episodes: range(11),
    detected: "ayer, 18:40",
  },
  {
    slug: "cero-gravedad",
    title: "Cero Gravedad",
    description: "Una liga juvenil de balonmano en una estación orbital a punto de cerrar.",
    episodes: range(1),
    detected: "hoy, 14:20",
  },
];

const bySlug = new Map(animes.map((anime) => [anime.slug, anime]));
export function findAnime(slug: string | null) {
  return slug ? bySlug.get(slug) : undefined;
}

/** Último Episodio no especial. */
export function lastEpisode(anime: Anime) {
  return Math.max(...anime.episodes.filter(Number.isInteger));
}

export const isSpecial = (episode: number) => !Number.isInteger(episode);

/** Cuántos Episodios no especiales ya publicados entran desde ese inicio. */
export function countFrom(anime: Anime, start: number) {
  return Math.max(0, lastEpisode(anime) - start + 1);
}

export const pad = (episode: number) =>
  isSpecial(episode) ? String(episode) : String(episode).padStart(2, "0");

/** Últimos agregados, en el orden de jkanime. */
export const latest: { slug: string; episode: number }[] = [
  { slug: "faro-de-sal", episode: 12 },
  { slug: "cero-gravedad", episode: 1 },
  { slug: "kitsune-express", episode: 8 },
  { slug: "acero-y-ciruelo", episode: 17 },
  { slug: "taller-de-gigantes", episode: 5 },
  { slug: "los-mil-mares", episode: 1124 },
  { slug: "sopa-para-el-rey-demonio", episode: 3 },
  { slug: "invierno-en-el-anden-7", episode: 11 },
  { slug: "los-mil-mares", episode: 1122.5 },
  { slug: "club-de-astronomia", episode: 24 },
  { slug: "taller-de-gigantes", episode: 4 },
  { slug: "acero-y-ciruelo", episode: 16 },
];

export function searchAnimes(query: string) {
  const plain = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  return animes.filter((anime) => plain(anime.title).includes(plain(query.trim())));
}
