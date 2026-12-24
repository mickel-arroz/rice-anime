import { type Anime, type AnimeUpload, animeSlug } from "@rice-anime/shared";
import type { AnimeDetail, AnimeVisto } from "../shared/jkanime.ts";
import type { Catalogo } from "./catalogo.ts";
import type { AnimeReader, KnownEpisodios } from "./jkanime/anime.ts";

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
  /** Las subidas en curso, por slug. */
  const uploads = new Map<string, Promise<void>>();
  /** Lo leído que no se pudo subir, por slug. */
  const unsaved = new Map<string, AnimeUpload>();

  const close = () => current.abort();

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
      const show = (detail: Pick<AnimeDetail, "reading"> & Partial<AnimeDetail>) => {
        if (!signal.aborted) onChange({ slug, anime: null, progress: null, ...detail });
      };

      const saved = await getSaved(slug);
      if (signal.aborted) return;
      if (saved) show({ anime: saved, reading: "pending" });
      const reading = await reader.read(slug, {
        known: saved && knownFrom(saved),
        signal,
        // Con algo guardado a la vista, por dónde va la lectura no le dice nada al Usuario.
        onProgress: (progress) => saved || show({ progress, reading: "pending" }),
      });
      if (reading.status === "cancelled") return;
      if (reading.status !== "read") return show({ anime: saved, reading: reading.status });
      const leido = reading.value;
      if (!leido) return show({ anime: saved, reading: "missing" });

      const savedNumbers = new Set(saved?.episodios.map(({ number }) => number));
      const episodios = leido.episodios.filter(({ number }) => !savedNumbers.has(number));
      const nuevo = { ...leido, episodios };
      show({ anime: merge(saved, nuevo), reading: "read" });
      await save(slug, nuevo);
      if (episodios.length === 0 || signal.aborted) return;
      // La fecha de detección la pone la API.
      const updated = await getSaved(slug);
      if (updated) show({ anime: updated, reading: "read" });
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

function knownFrom({ episodios }: Anime): KnownEpisodios | null {
  const last = episodios.at(-1);
  return last ? { count: episodios.length, last: last.number } : null;
}

/** Lo guardado con lo recién leído, que son solo los Episodios que faltaban. */
function merge(saved: Anime | null, { episodios, ...metadata }: AnimeUpload): AnimeVisto {
  const added = episodios.map((episodio) => ({
    ...episodio,
    special: !Number.isInteger(episodio.number),
    detectedAt: null,
  }));
  return {
    title: metadata.title,
    imageUrl: metadata.imageUrl ?? saved?.imageUrl ?? null,
    description: metadata.description ?? saved?.description ?? null,
    episodios: [...(saved?.episodios ?? []), ...added].sort((a, b) => a.number - b.number),
  };
}
