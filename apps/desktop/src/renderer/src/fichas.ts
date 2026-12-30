import {
  type FichaDeAnime,
  type FichaRef,
  type FichasDeAnime,
  fichaUrl,
  hasFicha,
  maxEpisodiosApart,
  type Seguimiento,
  type SitioId,
  sitioOf,
} from "@rice-anime/shared";
import { type DescargasDeEstaPc, isSameAnimeIn } from "../../shared/descargas.ts";
import type { AnimeVisto, EpisodioVisto } from "../../shared/sitios.ts";
import { numbersSentence } from "./numeros.ts";
import { namesText } from "./sitios-text.ts";

/** El menor y el mayor de los Episodios de una Ficha. */
interface RangoDeEpisodios {
  first: number;
  last: number;
}

const rangoText = ({ first, last }: RangoDeEpisodios) =>
  first === last ? `Solo el Episodio ${last}` : `Episodios del ${first} al ${last}`;

const sinEpisodios = "Todavía no tiene Episodios";

/** Lo que se sabe de una Ficha cuya lista nunca se leyó: los Episodios que trajeron los Últimos agregados. */
const sueltosText = ({ first, last }: RangoDeEpisodios) =>
  first === last
    ? `conocemos el Episodio ${last}`
    : `conocemos algunos Episodios, hasta el ${last}`;

/** Hasta dónde llega una Ficha, sin punto final. */
function knownText({ isListed, episodios }: NonNullable<FichaDeAnime["ficha"]>) {
  if (isListed) return episodios ? rangoText(episodios) : sinEpisodios;
  return episodios ? `Solo ${sueltosText(episodios)}` : "Todavía no conocemos sus Episodios";
}

/** La Ficha que el Anime ya tiene, al elegir la de otro Sitio. `momentOf` dice cuándo fue algo. */
export function conocidaText({ sitio, ficha }: FichaDeAnime, momentOf: (iso: string) => string) {
  const { name } = sitioOf(sitio);
  const { isListed = false, episodios = null } = ficha ?? {};
  if (!isListed)
    return episodios
      ? `De ${name} solo ${sueltosText(episodios)}.`
      : `De ${name} todavía no conocemos sus Episodios.`;
  if (!episodios) return `En ${name} todavía no tiene Episodios.`;
  const isOne = episodios.first === episodios.last;
  const known = isOne ? `solo está el Episodio ${episodios.last}` : `hay ${rangoText(episodios)}`;
  return `En ${name} ${known}. El último se detectó ${momentOf(episodios.lastDetectedAt)}.`;
}

/** Los Sitios donde el Anime tiene Ficha, por prioridad. */
const conFicha = (sitios: FichaDeAnime[]) =>
  sitios.filter(({ ficha }) => ficha).map(({ sitio }) => sitioOf(sitio));

/**
 * Qué se dice de una Ficha: hasta dónde llega y por qué es esa, o por qué no hay ninguna. `sitios` es lo que hay
 * en todos, por prioridad.
 */
export function fichaText({ sitio, estado, ficha }: FichaDeAnime, sitios: FichaDeAnime[]) {
  if (ficha) {
    const why = { paired: " Emparejada sola.", chosen: " La elegiste tú." };
    return `${knownText(ficha)}.${estado === "paired" || estado === "chosen" ? why[estado] : ""}`;
  }
  const [principal] = conFicha(sitios);
  const sigue = principal ? ` Este Anime sigue con ${principal.name}.` : "";
  switch (estado) {
    case "unclear":
      return "Hay varias parecidas. Elige cuál es.";
    case "missing":
      return `No la encontramos.${sigue}`;
    case "none":
      return "Dijiste que no está aquí.";
    default: {
      // Se busca cuando a los que van antes les falta algo.
      const index = sitios.findIndex((one) => one.sitio === sitio);
      const anteriores = conFicha(sitios.slice(0, Math.max(index, 0)));
      if (anteriores.length === 0) return `Todavía no la hemos buscado.${sigue}`;
      const tienen = anteriores.length === 1 ? "tiene" : "tienen";
      return `Todavía no ha hecho falta. Si ${namesText(anteriores)} no ${tienen} un Episodio, la buscamos solos.`;
    }
  }
}

/**
 * Los Episodios de un Anime, de menor a mayor: los de la Ficha a la vista y los que solo tiene otra. `fichas`
 * es `null` si no se saben.
 */
export function episodiosDeAnime(aLaVista: EpisodioVisto[], fichas: FichasDeAnime | null) {
  if (!fichas) return aLaVista;
  const hasOtra = fichas.sitios.filter(({ ficha }) => ficha).length > 1;
  const vistos = withEarliestDates(aLaVista, fichas.episodios, hasOtra);
  const seen = new Set(aLaVista.map(({ number }) => number));
  const deOtras = fichas.episodios.filter(({ number }) => !seen.has(number));
  return [...vistos, ...deOtras].sort((a, b) => a.number - b.number);
}

/**
 * De esos, los que solo tiene en Sitios apagados: se ven con lo que ya pasó con ellos, y no se pueden pedir. `aLaVista`
 * son los de la Ficha a la vista, que puede tener alguno que la API todavía no sepa.
 */
export function noDisponiblesDe(aLaVista: EpisodioVisto[], fichas: FichasDeAnime | null) {
  const seen = new Set(aLaVista.map(({ number }) => number));
  return (fichas?.noDisponibles ?? []).filter((number) => !seen.has(number));
}

/**
 * Los mismos Episodios, con la fecha en que los detectó la primera de las Fichas del Anime: `detectados` son los
 * de todas ellas. Es la regla de `detectedAtOf`, en la API, y cambian a la vez: los que no superan lo que ya tenía otra cuentan como detectados, aunque ella
 * se los salte.
 */
function withEarliestDates(
  episodios: EpisodioVisto[],
  detectados: FichasDeAnime["episodios"],
  hasOtra: boolean,
) {
  // Los dos van de menor a mayor: basta con recorrerlos una vez.
  let index = 0;
  return episodios.map((episodio): EpisodioVisto => {
    while ((detectados[index]?.number ?? Number.POSITIVE_INFINITY) < episodio.number) index++;
    const known = detectados[index];
    if (!known || (known.number !== episodio.number && !hasOtra)) return episodio;
    const { detectedAt } = episodio;
    const isEarlier = !detectedAt || Date.parse(known.detectedAt) < Date.parse(detectedAt);
    return isEarlier ? { ...episodio, detectedAt: known.detectedAt } : episodio;
  });
}

/**
 * El Tipo y el Estado de un Anime cuando se acaba de leer su Ficha de ese Sitio: como en la API, manda la del
 * que va antes, si los dice. `fichas` es `null` si no se saben.
 */
export function dichoDeAnime(
  sitio: SitioId,
  leido: Pick<FichasDeAnime, "tipo" | "estado"> | Pick<AnimeVisto, "tipo" | "estado"> | null,
  fichas: FichasDeAnime | null,
) {
  const principal = fichas?.sitios.find((one) => one.ficha || one.sitio === sitio);
  const hasAnterior = principal !== undefined && principal.sitio !== sitio;
  const [first, then] = hasAnterior ? [fichas, leido] : [leido, fichas];
  return {
    tipo: first?.tipo ?? then?.tipo ?? undefined,
    estado: first?.estado ?? then?.estado ?? undefined,
  };
}

/**
 * Dice si alguna de las Fichas de un Anime tiene ese Episodio. `episodios` son los de todas ellas; mientras no
 * se saben cuáles son, sí.
 */
export function availableIn(episodios: Pick<EpisodioVisto, "number">[], areFichasKnown: boolean) {
  const numbers = new Set(episodios.map(({ number }) => number));
  return (number: number) => !areFichasKnown || numbers.has(number);
}

/** Las que tienen ese Episodio, o puede que lo tengan, en el orden de sus Sitios. */
export const fichasCon = (number: number, { sitios }: Pick<FichasDeAnime, "sitios">): FichaRef[] =>
  sitios.flatMap(({ sitio, ficha }) => {
    if (!ficha) return [];
    const { slug, isListed, episodios } = ficha;
    // De una lista que nunca se leyó no se sabe hasta dónde llega.
    const isOut = !episodios || number < episodios.first || number > episodios.last;
    return isListed && isOut ? [] : { sitio, slug };
  });

/** Lo que se dice bajo el título "Fichas". */
export function fichasIntro(sitios: FichaDeAnime[]) {
  const [principal, ...others] = conFicha(sitios);
  const more = () => {
    if (others.length > 0) return " Si una es de otro, cámbiala o quítala.";
    const isFirst = principal?.id === sitios[0]?.sitio;
    return principal && !isFirst ? ` El nombre y la portada salen de ${principal.name}.` : "";
  };
  return `Lo que publica cada Sitio de este Anime.${more()}`;
}

/** Su página, como se lee: "jkanime.net/karin". */
export const fichaAddress = (ficha: FichaRef) =>
  fichaUrl(ficha)
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");

/**
 * Hasta dónde llega una candidata, frente a la Ficha que el Anime ya tiene. `isFar`: tanto que puede ser de
 * otro Anime.
 */
export function comparedText(candidata: RangoDeEpisodios | null, conocida: FichaDeAnime | null) {
  // De una lista que nunca se leyó no se sabe hasta dónde llega.
  const known = conocida?.ficha?.isListed ? conocida.ficha.episodios : null;
  const text = candidata ? rangoText(candidata) : sinEpisodios;
  if (!conocida || !known) return { text: `${text}.`, isFar: false };
  const { name } = sitioOf(conocida.sitio);
  if (candidata?.last === known.last)
    return { text: `${text}, igual que en ${name}.`, isFar: false };
  const isFar = candidata !== null && Math.abs(candidata.last - known.last) > maxEpisodiosApart;
  const against = `En ${name} llega al ${known.last}`;
  return { text: `${text}. ${against}${isFar ? ": puede ser otra temporada" : ""}.`, isFar };
}

/**
 * El Seguimiento del Anime con esa candidata: si ella se sigue aparte, los dos se unen y queda el más antiguo.
 * `undefined` si no se sigue ninguno.
 */
export function oldestWith(own: Seguimiento | undefined, deCandidata: Seguimiento | undefined) {
  const isAlone = deCandidata?.fichas.length === 1;
  return [own, isAlone ? deCandidata : undefined]
    .filter((one) => one !== undefined)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
}

/**
 * Cómo quedarían los Episodios de un Anime con esa Ficha en su Sitio, en lugar de la que tenga: los de ella y
 * los que tiene por las de los otros Sitios.
 */
export function conFichaElegida(
  elegida: FichaRef,
  episodios: EpisodioVisto[],
  fichas: FichasDeAnime | null,
) {
  const otras = (fichas?.sitios ?? []).flatMap(({ sitio, ficha }) =>
    ficha && sitio !== elegida.sitio
      ? [{ ref: { sitio, slug: ficha.slug }, tramo: ficha.episodios }]
      : [],
  );
  if (!fichas || otras.length === 0) return { episodios, deOtras: [], emparejados: [elegida] };
  const { noDisponibles = [] } = fichas;
  const deOtras = fichas.episodios.filter(
    ({ number }) =>
      !noDisponibles.includes(number) &&
      otras.some(({ tramo }) => tramo && number >= tramo.first && number <= tramo.last),
  );
  const emparejados = [...otras.map(({ ref }) => ref), elegida];
  return { episodios: withEarliestDates(episodios, fichas.episodios, true), deOtras, emparejados };
}

/** Qué pasa al quitar la Ficha de un Sitio. `sitios` es lo que hay en todos, por prioridad. */
export function removalText(sitio: SitioId, title: string, sitios: FichaDeAnime[]) {
  const [principal, siguiente] = conFicha(sitios);
  const change =
    sitio === principal?.id && siguiente
      ? `El nombre, la portada y los Episodios de ${title} pasan a salir de ${siguiente.name}, y la app no vuelve a emparejarla sola.`
      : `La app deja de buscar ahí los Episodios de ${title}, y no vuelve a emparejarla sola.`;
  return `${change} Tus archivos y tu historial se conservan.`;
}

export interface QuitadasOffer {
  title: string;
  text: string;
  /** Los textos de los botones. `redownload` es `null` si ya no hay de dónde bajarlos. */
  keep: string;
  redownload: { text: string; numbers: number[] } | null;
}

/**
 * Lo que bajó bien en esta PC de una Ficha que el Usuario quitó del Anime, hasta que diga qué hacer. `null`
 * si no hay nada. `isAvailable` dice si alguna de sus Fichas tiene ese Episodio.
 */
export function quitadasOffer(
  ficha: FichaRef,
  isAvailable: (number: number) => boolean,
  fuentes: DescargasDeEstaPc,
): QuitadasOffer | null {
  const { current, cola, terminadas, emparejados } = fuentes;
  const isOfAnime = isSameAnimeIn(fuentes, ficha);
  const pedidos = new Set([
    ...(current && isOfAnime(current) ? [current.number] : []),
    ...(cola ?? []).filter(isOfAnime).flatMap(({ episodios }) => episodios.map((e) => e.number)),
  ]);
  const found = terminadas
    .filter((one) => isOfAnime(one) && !pedidos.has(one.number))
    .flatMap(({ number, exitosa }) =>
      exitosa?.quitada ? [{ number, sitio: exitosa.quitada.sitio }] : [],
    )
    .sort((a, b) => a.number - b.number);
  if (found.length === 0) return null;

  const numbers = found.map(({ number }) => number);
  const [available, gone] = [true, false].map((wanted) =>
    numbers.filter((number) => isAvailable(number) === wanted),
  ) as [number[], number[]];
  const fichas = emparejados.find((fichas) => hasFicha({ fichas }, ficha)) ?? [ficha];
  // En cada Sitio de donde salieron hay ahora otra.
  const isChanged = found.every(({ sitio }) => fichas.some((one) => one.sitio === sitio));
  const isOne = numbers.length === 1;
  return {
    title: `${isOne ? "1 Episodio salió" : `${numbers.length} Episodios salieron`} de la Ficha que ${isChanged ? "cambiaste" : "quitaste"}`,
    text: offerText(numbers, available, gone),
    keep: isOne ? "Dejarlo así" : "Dejarlos así",
    redownload:
      available.length > 0
        ? { text: `Volver a ${redownloadName(numbers, available)}`, numbers: available }
        : null,
  };
}

function redownloadName(numbers: number[], available: number[]) {
  if (numbers.length === 1) return "descargarlo";
  return `descargar ${available.length === 1 ? `el ${available[0]}` : `los ${available.length}`}`;
}

function offerText(numbers: number[], available: number[], gone: number[]) {
  const doubt = `${numbersSentence(numbers)} ${numbers.length === 1 ? "puede" : "pueden"} ser de otro Anime`;
  const missing = "en las Fichas que quedan";
  if (available.length === 0) {
    return `${doubt}, y no ${numbers.length === 1 ? "está" : "están"} ${missing}.`;
  }
  const isOne = available.length === 1;
  const again =
    gone.length === 0
      ? `descargarl${isOne ? "o" : "os"}`
      : `descargar ${isOne ? `el ${available[0]}` : "los demás"}`;
  return [
    `${doubt}.`,
    gone.length > 0 &&
      `${numbersSentence(gone)} no ${gone.length === 1 ? "está" : "están"} ${missing}.`,
    `Al volver a ${again}, ${isOne ? "el" : "cada"} archivo se reemplaza cuando el nuevo está entero.`,
  ]
    .filter(Boolean)
    .join(" ");
}
