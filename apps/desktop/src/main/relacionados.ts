import {
  type FichaRef,
  fichaKey,
  isSameFicha,
  nameKey,
  type SitioId,
  type TipoDeAnime,
} from "@rice-anime/shared";
import type {
  AnimeConTitulo,
  AnimeEncontrado,
  LineaDeTiempo,
  Relacionado,
  SitioReading,
} from "../shared/sitios.ts";
import type { RelacionadoLeido, RelacionadosLeidos } from "./sitios/adapter.ts";

/**
 * Los relacionados de un Anime, del más antiguo al más nuevo, con él en su lugar. Los que no tienen fecha van
 * al final, y los que se estrenan después de `today` no salen. `null` si no queda ninguno.
 */
export function lineaDeTiempo(
  abierto: FichaRef & Pick<Relacionado, "tipo">,
  { startDate, animes }: RelacionadosLeidos,
  today: string,
): LineaDeTiempo | null {
  const shown = animes
    .filter(
      (one, index) =>
        !isSameFicha(one, abierto) &&
        animes.findIndex((other) => isSameFicha(other, one)) === index &&
        (one.startDate === null || one.startDate <= today),
    )
    // Los que empatan, como todos los de un Sitio que no da fechas, quedan en el orden de la página.
    .sort((a, b) => compare(a.startDate ?? noDate, b.startDate ?? noDate));
  if (shown.length === 0) return null;
  /** Sin la fecha del abierto, de lo único que se sabe que salió antes es de sus precuelas. */
  const isAnterior = (one: RelacionadoLeido) =>
    startDate === null
      ? one.relacion === "Precuela"
      : one.startDate !== null && one.startDate < startDate;
  return {
    anteriores: shown.filter(isAnterior).map(toRelacionado),
    abierto: { year: yearOf(startDate), tipo: abierto.tipo ?? null },
    posteriores: shown.filter((one) => !isAnterior(one)).map(toRelacionado),
  };
}

/** Va después que cualquier fecha. */
const noDate = "~";
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const yearOf = (date: string | null) => (date === null ? null : Number(date.slice(0, 4)));
const toRelacionado = ({ startDate, ...one }: RelacionadoLeido): Relacionado => ({
  ...one,
  year: yearOf(startDate),
});

/** Busca Animes en un Sitio. Que falle no tiene consecuencias. */
export type SearchComplemento = (
  sitio: SitioId,
  text: string,
  signal: AbortSignal,
) => Promise<SitioReading<AnimeEncontrado[]>>;

/**
 * Pone el tipo a los relacionados cuyo Sitio no lo dice ahí, con una sola búsqueda. Los que no encuentra se
 * quedan sin él. Recuerda lo que ya buscó: al pasar de un Anime a otro suelen ser los mismos.
 */
export function createTipos(search: SearchComplemento) {
  /** Por su Ficha: `null` si se buscó y no se sabe. */
  const known = new Map<string, TipoDeAnime | null>();

  return async (
    linea: LineaDeTiempo,
    abierto: AnimeConTitulo,
    signal: AbortSignal,
  ): Promise<LineaDeTiempo> => {
    const pending = [...linea.anteriores, ...linea.posteriores].filter(
      ({ tipo }) => tipo === undefined,
    );
    if (pending.length === 0) return linea;
    const unknown = pending.filter((one) => !known.has(fichaKey(one)));
    if (unknown.length > 0) {
      const titles = unknown.map(({ title }) => title);
      const text = textoDeBusqueda(titles, abierto.title);
      const reading = await search(abierto.sitio, text, signal);
      if (reading.status === "read") {
        for (const one of unknown) known.set(fichaKey(one), null);
        for (const one of reading.value) known.set(fichaKey(one), one.tipo ?? null);
      }
    }
    const complete = (one: Relacionado) => ({
      ...one,
      tipo: one.tipo ?? known.get(fichaKey(one)) ?? null,
    });
    return {
      ...linea,
      anteriores: linea.anteriores.map(complete),
      posteriores: linea.posteriores.map(complete),
    };
  };
}

/**
 * Lo que hay que buscar para encontrar de una vez a cuantos más mejor: las palabras con las que empiezan más de
 * esos títulos. Una sola, como "Kimi", encontraría de todo: vale si es el nombre entero de alguno o del Anime
 * abierto.
 */
export function textoDeBusqueda(titles: string[], abierto: string): string {
  const keys = titles.map(keysOf);
  const names = new Set([...titles, abierto].map((title) => keysOf(title).join(" ")));
  let best = { text: "", count: 0, length: 0 };
  for (const [index, title] of titles.entries()) {
    const words = wordsOf(title);
    for (let length = 1; length <= words.length; length++) {
      const start = (keys[index] ?? []).slice(0, length);
      // Termina en una palabra, y no en un signo suelto.
      if (!start.at(-1)) continue;
      if (length === 1 && !names.has(start.join(" "))) continue;
      const count = keys.filter((one) => start.every((key, at) => one[at] === key)).length;
      if (count < best.count || (count === best.count && length <= best.length)) continue;
      const text = words.slice(0, length).join(" ");
      best = { text: text.replace(/[^\p{L}\p{N}]+$/u, ""), count, length };
    }
  }
  return best.text;
}

const wordsOf = (title: string) => title.trim().split(/\s+/);
/** Lo que se compara de cada una. */
const keysOf = (title: string) => wordsOf(title).map(nameKey);
