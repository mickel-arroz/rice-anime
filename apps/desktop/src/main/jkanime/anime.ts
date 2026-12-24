import { setTimeout as sleep } from "node:timers/promises";
import { type AnimeUpload, episodioUrl, type ListedEpisodios } from "@rice-anime/shared";
import type { AnimeProgress, JkanimeReading } from "../../shared/jkanime.ts";
import type { JkanimeBrowser, OpenPage } from "./browser.ts";
import {
  type AnimePage,
  type EpisodioPage,
  PageChangedError,
  readAnime,
  readEpisodioPage,
} from "./reader.ts";

/** Lo que tarda en pedir la siguiente página de Episodios, para no cargar a jkanime. */
const pauseMs = 300;
/** Cuántos trae cada página. Si jkanime lo cambia, se nota y se lee la lista completa. */
const pageSize = 16;

/** Lo leído de un Anime. Si se dijo qué se conocía, puede traer solo los Episodios que faltaban. */
export type AnimeLeido = AnimeUpload;

interface ReadOptions {
  /** La lista que ya está en el Catálogo, para pedir solo los Episodios que faltan. */
  known: ListedEpisodios | null;
  signal: AbortSignal;
  /** La lectura empieza, o deja, de esperar a que el Usuario pase la Verificación anti-bots. */
  onWaiting?: (waiting: boolean) => void;
  onProgress?: (progress: AnimeProgress) => void;
}

interface AnimeReaderOptions {
  browser: Pick<JkanimeBrowser, "read">;
  siteUrl: string;
  pause?: () => Promise<void>;
}

export type AnimeReader = ReturnType<typeof createAnimeReader>;

/** Lee Animes de jkanime, con su lista de Episodios. */
export function createAnimeReader({
  browser,
  siteUrl,
  pause = () => sleep(pauseMs),
}: AnimeReaderOptions) {
  return {
    /** Lee un Anime. `null` es que jkanime no lo tiene. */
    read(
      slug: string,
      { known, signal, onWaiting, onProgress = () => {} }: ReadOptions,
    ): Promise<JkanimeReading<AnimeLeido | null>> {
      const parse = async (page: OpenPage): Promise<AnimeLeido | null> => {
        const found = readAnime(page);
        if (!found) return null;
        const { list, ...metadata } = found;
        onProgress({ ...metadata, read: 0, total: null });
        const { numbers, listed } = await readNumbers(
          openList(page, list, pause),
          known,
          (read, total) => onProgress({ ...metadata, read, total }),
        );
        const episodios = numbers.map((number) => ({ number, url: episodioUrl(slug, number) }));
        return { ...metadata, episodios, listed };
      };
      return browser.read(new URL(`/${slug}/`, siteUrl).href, parse, signal, onWaiting);
    },
  };
}

type LoadPage = (number: number) => Promise<EpisodioPage>;
type OnRead = (read: number, total: number) => void;

/** La lista de Episodios de una página abierta: pide una página de la lista cada vez, con pausas. */
function openList(page: OpenPage, { id, token }: AnimePage["list"], pause: () => Promise<void>) {
  let isFirst = true;
  const loadPage: LoadPage = async (number) => {
    if (!isFirst) await pause();
    isFirst = false;
    const { html } = await page.post(`/ajax/episodes/${id}/${number}`, { _token: token });
    return readEpisodioPage(html);
  };
  return loadPage;
}

/** Episodios seguidos de la lista de jkanime, hasta el último, y cuántos tiene en total. */
interface ListEnd {
  numbers: number[];
  total: number;
}

/** Los números de los Episodios que faltan, o de todos, de menor a mayor. */
async function readNumbers(loadPage: LoadPage, known: ListedEpisodios | null, onRead: OnRead) {
  const missing = known && known.count > 0 ? await readMissing(loadPage, known, onRead) : null;
  // La lista pudo cambiar a mitad de la lectura; dos veces seguidas ya no es casualidad.
  const found =
    missing ?? (await readFrom(loadPage, 1, onRead)) ?? (await readFrom(loadPage, 1, onRead));
  if (!found) throw new PageChangedError("La lista de Episodios no cuadra con su total");
  const { numbers, total } = found;
  const listed: ListedEpisodios = {
    count: total,
    last: numbers.at(-1) ?? (missing && known ? known.last : null),
  };
  return { numbers: [...new Set(numbers)].sort((a, b) => a - b), listed };
}

/**
 * Los Episodios que van después de los conocidos, empezando por la página donde está el último de
 * ellos. `null` si algo no cuadra con lo conocido: entonces hay que leer la lista completa.
 */
async function readMissing(
  loadPage: LoadPage,
  { count, last }: ListedEpisodios,
  onRead: OnRead,
): Promise<ListEnd | null> {
  const firstPage = Math.ceil(count / pageSize);
  const lastIndex = count - 1 - (firstPage - 1) * pageSize;
  const found = await readFrom(loadPage, firstPage, onRead, (page) => {
    // Si se añadió o quitó alguno antes, el último conocido ya no está en su sitio.
    return page.perPage === pageSize && page.episodios[lastIndex]?.number === last;
  }).catch((error: unknown) => {
    // Puede que esa página ya no exista. Si jkanime cambió de verdad, fallará también la primera.
    if (error instanceof PageChangedError) return null;
    throw error;
  });
  if (!found) return null;
  const numbers = found.numbers.slice(lastIndex + 1);
  const inOrder = numbers.every((number, index) => number > (numbers[index - 1] ?? last ?? 0));
  return inOrder ? { ...found, numbers } : null;
}

/** Los Episodios desde una página hasta la última. `null` si no son los que jkanime dice tener. */
async function readFrom(
  loadPage: LoadPage,
  firstPage: number,
  onRead: OnRead,
  isExpected: (first: EpisodioPage) => boolean = () => true,
): Promise<ListEnd | null> {
  const first = await loadPage(firstPage);
  if (first.page !== firstPage || !isExpected(first)) return null;
  const skipped = (firstPage - 1) * first.perPage;
  const episodios = [...first.episodios];
  onRead(skipped + episodios.length, first.total);

  for (let number = firstPage + 1; number <= first.lastPage; number++) {
    const next = await loadPage(number);
    if (next.page !== number || next.total !== first.total) return null;
    episodios.push(...next.episodios);
    onRead(skipped + episodios.length, first.total);
  }
  const ids = new Set(episodios.map(({ id }) => id));
  const isComplete = skipped + ids.size === first.total && ids.size === episodios.length;
  if (!isComplete) return null;
  return { numbers: episodios.map(({ number }) => number), total: first.total };
}
