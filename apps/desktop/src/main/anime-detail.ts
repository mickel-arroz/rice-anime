import {
  type Anime,
  type AnimeUpload,
  animeSlug,
  episodioUrl,
  isSpecial,
} from "@rice-anime/shared";
import type { AnimeDetail, AnimeVisto } from "../shared/jkanime.ts";
import type { Catalogo } from "./catalogo.ts";
import type { AnimeReader } from "./jkanime/anime.ts";

interface AnimeDetailOptions {
  reader: AnimeReader;
  catalogo: Catalogo;
  onChange(detail: AnimeDetail): void;
  /** El Catálogo ya tiene Episodios de ese Anime que antes no tenía. */
  onEpisodiosSaved(slug: string): void;
}

/**
 * El Detalle de Anime. Muestra enseguida lo guardado en el Catálogo, lee en jkanime lo que falta y
 * lo sube. Hay uno solo a la vez: abrir otro cancela la lectura del anterior.
 */
export function createAnimeDetail(options: AnimeDetailOptions) {
  const { reader, catalogo, onChange, onEpisodiosSaved } = options;
  let current = new AbortController();
  /** El detalle a la vista. */
  let view: DetailView | null = null;
  /** Las subidas en curso, por slug. */
  const uploads = new Map<string, Promise<void>>();
  /** Lo leído que no se pudo subir, por slug. */
  const unsaved = new Map<string, AnimeUpload>();

  const close = () => {
    current.abort();
    view = null;
  };

  /** Lo guardado. Sin conexión con la API se sigue igual, como si no hubiera nada. */
  async function getSaved(slug: string): Promise<Anime | null> {
    // Una subida a medias parecería una lista más corta.
    await uploads.get(slug);
    return catalogo.getAnime(slug).catch(() => null);
  }

  /** Sube lo leído. Si falla queda pendiente, por si el Usuario sigue el Anime. */
  async function save(slug: string, leido: AnimeUpload) {
    const upload = catalogo.saveAnime(slug, leido).then(
      () => {
        unsaved.delete(slug);
        if (leido.episodios.length > 0) onEpisodiosSaved(slug);
      },
      (error: unknown) => {
        unsaved.set(slug, leido);
        console.error(`No se pudo guardar ${slug} en el Catálogo:`, error);
      },
    );
    uploads.set(slug, upload);
    await upload;
    if (uploads.get(slug) === upload) uploads.delete(slug);
  }

  return {
    async open(slug: string) {
      // Llega por IPC: el tipo no garantiza el valor.
      animeSlug.parse(slug);
      close();
      current = new AbortController();
      const { signal } = current;
      const show: DetailView["show"] = (detail) => {
        if (signal.aborted) return;
        opened.reading = detail.reading;
        onChange({ slug, anime: null, progress: null, ...detail });
      };
      const opened: DetailView = { slug, saved: null, reading: "pending", show };
      view = opened;

      opened.saved = await getSaved(slug);
      if (signal.aborted) return;
      if (opened.saved) show({ anime: visto(opened.saved), reading: "pending" });
      const reading = await reader.read(slug, {
        known: opened.saved?.listed ?? null,
        signal,
        // Con una lista guardada a la vista, por dónde va la lectura no le dice nada al Usuario.
        onProgress: (progress) =>
          opened.saved?.listed ||
          show({ anime: visto(opened.saved), progress, reading: "pending" }),
      });
      const { saved } = opened;
      if (reading.status === "cancelled") return;
      if (reading.status !== "read") return show({ anime: visto(saved), reading: reading.status });
      const leido = reading.value;
      if (!leido) return show({ anime: visto(saved), reading: "missing" });

      const savedNumbers = new Set(saved?.episodios.map(({ number }) => number));
      const episodios = leido.episodios.filter(({ number }) => !savedNumbers.has(number));
      const nuevo = { ...leido, episodios };
      show({ anime: merge(slug, saved, nuevo), reading: "read" });
      await save(slug, nuevo);
      if (episodios.length === 0 || signal.aborted) return;
      // La fecha de detección la pone la API.
      const updated = await getSaved(slug);
      if (updated) show({ anime: visto(updated), reading: "read" });
    },
    /** El Catálogo tiene Episodios nuevos de ese Anime, leídos aparte: si está a la vista, salen. */
    async refresh(slug: string) {
      const opened = view;
      if (opened?.slug !== slug) return;
      const updated = await getSaved(slug);
      // Si lo recién leído no se pudo guardar, el Catálogo sabe menos que lo que está a la vista.
      if (!updated || (opened.reading === "read" && !updated.listed)) return;
      opened.saved = updated;
      opened.show({ anime: visto(updated), reading: opened.reading });
    },
    /** Deja de leer. Lo que ya se leyó se termina de subir. */
    close,
    /**
     * Espera a que lo leído de ese Anime esté en el Catálogo, y vuelve a subirlo si había fallado.
     * Rechaza si no se pudo.
     */
    async ensureSaved(slug: string) {
      await uploads.get(slug);
      const pending = unsaved.get(slug);
      if (pending) await save(slug, pending);
      if (unsaved.has(slug)) throw new Error(`${slug} no está en el Catálogo`);
    },
  };
}

interface DetailView {
  slug: string;
  /** Lo que tiene de él el Catálogo. */
  saved: Anime | null;
  reading: AnimeDetail["reading"];
  /** Lo muestra, si no se ha cerrado. */
  show(detail: Pick<AnimeDetail, "reading"> & Partial<AnimeDetail>): void;
}

const visto = (saved: Anime | null): AnimeVisto | null =>
  saved && { ...saved, complete: saved.listed !== null };

/** Lo guardado con lo recién leído, que son solo los Episodios que faltaban. */
function merge(
  slug: string,
  saved: Anime | null,
  { episodios, ...metadata }: AnimeUpload,
): AnimeVisto {
  const added = episodios.map(({ number }) => ({
    number,
    url: episodioUrl(slug, number),
    special: isSpecial(number),
    detectedAt: null,
  }));
  return {
    title: metadata.title,
    imageUrl: metadata.imageUrl ?? saved?.imageUrl ?? null,
    description: metadata.description ?? saved?.description ?? null,
    complete: true,
    episodios: [...(saved?.episodios ?? []), ...added].sort((a, b) => a.number - b.number),
  };
}
