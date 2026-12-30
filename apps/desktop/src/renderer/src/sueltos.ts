import { isSpecial } from "@rice-anime/shared";
import type { CasillaState } from "./casillas.ts";
import { episodiosText, numbersSentence, numbersText } from "./numeros.ts";

/** Los que ya están, o ya se pidieron. Los demás los puede pedir el Usuario, aunque su archivo se borrara. */
const noElegibles: ReadonlySet<CasillaState> = new Set<CasillaState>([
  "downloaded",
  "downloading",
  "queued",
  "paused",
  "apart",
  "no-sitio",
  "upcoming",
]);
/** Si un Episodio así se puede elegir como suelto. */
export const canBeSuelto = (state: CasillaState) => !noElegibles.has(state);

/** Entre cuáles se elige. */
export interface Elegibles {
  /** Los del Anime, de menor a mayor. */
  numbers: number[];
  canPick: (number: number) => boolean;
}

/** Los Episodios sueltos que lleva elegidos el Usuario. */
export interface SueltosMarcados {
  chosen: ReadonlySet<number>;
  /** De dónde sale un rango, y hasta dónde llegó lo último que hizo. `null` si todavía no hizo nada. */
  range: { from: number; to: number } | null;
  /** Lo que había elegido antes de ese rango: al encogerlo, vuelve. */
  before: ReadonlySet<number>;
  /** El rango quita en vez de agregar. */
  isRemoving: boolean;
}

export const sinMarcar: SueltosMarcados = {
  chosen: new Set(),
  range: null,
  before: new Set(),
  isRemoving: false,
};

/** Los elegidos, de menor a mayor, sin los que ya no se pueden pedir. */
export const sueltosIn = ({ chosen }: SueltosMarcados, { numbers, canPick }: Elegibles) =>
  numbers.filter((number) => chosen.has(number) && canPick(number));

/** Un rango saldrá de ahí. */
const rangeFrom = (chosen: ReadonlySet<number>, from: number): SueltosMarcados => ({
  ...{ chosen, before: chosen, isRemoving: false },
  range: { from, to: from },
});

/** Pulsa un Episodio: lo marca o, si ya lo estaba, lo desmarca. */
export function press(
  { chosen }: SueltosMarcados,
  number: number,
  { canPick }: Elegibles,
): SueltosMarcados {
  const next = new Set(chosen);
  if (!next.delete(number) && canPick(number)) next.add(number);
  return rangeFrom(next, number);
}

/** Va a otra casilla sin marcarla. */
export const moveTo = ({ chosen }: SueltosMarcados, number: number) => rangeFrom(chosen, number);

/** Empieza a arrastrar desde un Episodio: si ya estaba marcado, desmarca los que recorra. */
export const dragFrom = ({ chosen }: SueltosMarcados, number: number): SueltosMarcados => ({
  ...rangeFrom(chosen, number),
  isRemoving: chosen.has(number),
});

/** Arrastra hasta ese Episodio. El rango salta los especiales y los que no se pueden pedir. */
export function dragTo(
  { range, before, isRemoving }: SueltosMarcados,
  to: number,
  { numbers, canPick }: Elegibles,
): SueltosMarcados {
  const from = range?.from ?? to;
  const [first, last] = [Math.min(from, to), Math.max(from, to)];
  const chosen = new Set(before);
  for (const number of numbers) {
    if (number < first || number > last || !canPick(number)) continue;
    // Un especial solo se elige pulsándolo.
    if (isSpecial(number) && range) continue;
    if (isRemoving) chosen.delete(number);
    else chosen.add(number);
  }
  return { chosen, range: { from, to }, before, isRemoving };
}

/**
 * Con Mayús, marca hasta ese Episodio. `focused`: desde el teclado, dónde estaba el foco; si no es donde quedó
 * el rango, sale uno nuevo de ahí.
 */
export function extendTo(
  marcados: SueltosMarcados,
  to: number,
  elegibles: Elegibles,
  focused?: number,
) {
  const { range, isRemoving } = marcados;
  const from = focused ?? range?.from;
  // Lo que se quitó arrastrando ya no cuenta: esto solo agrega.
  const isNew = isRemoving || (focused !== undefined && focused !== range?.to);
  return dragTo(isNew && from !== undefined ? moveTo(marcados, from) : marcados, to, elegibles);
}

/** Cuántos lleva, cuáles son, y lo que dice el botón que los pide. */
export const elegidosText = (numbers: number[]) => ({
  count: numbers.length === 1 ? "1 elegido:" : `${numbers.length} elegidos:`,
  which: numbersText(numbers),
  confirm: `Descargar ${episodiosText(numbers.length)}`,
});

/** Lo que se dice al preguntar si también quiere seguir el Anime. */
export function preguntaText(numbers: number[]) {
  const which = numbersSentence(numbers);
  const [are, download] = numbers.length === 1 ? ["está", "Baja"] : ["están", "Bajan"];
  return `${which} ya ${are} en la cola. ${download} igual, lo sigas o no. Si lo sigues, ahora eliges desde cuál.`;
}

/** El botón para no seguirlo. */
export const noSeguirText = (numbers: number[]) =>
  numbers.length === 1 ? "No, solo este" : "No, solo estos";
