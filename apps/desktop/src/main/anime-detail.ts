import {
  type Ficha,
  type FichaRef,
  type FichaUpload,
  fichaRef,
  isSameFicha,
} from "@rice-anime/shared";
import type { AnimeDetail, AnimeVisto } from "../shared/sitios.ts";
import type { Catalogo } from "./catalogo.ts";
import type { SitioReader } from "./sitios/sitio-reader.ts";

interface AnimeDetailOptions {
  reader: Pick<SitioReader, "readAnime">;
  catalogo: Pick<Catalogo, "getFicha" | "saveFicha">;
  onChange(detail: AnimeDetail): void;
}

/**
 * El Detalle de Anime. Muestra enseguida lo guardado en el Catálogo, lee en el Sitio lo que falta y
 * lo sube. Hay uno solo a la vez: abrir otro cancela la lectura del anterior.
 */
export function createAnimeDetail({ reader, catalogo, onChange }: AnimeDetailOptions) {
  let current = new AbortController();
  /** El detalle a la vista. */
  let view: DetailView | null = null;

  const close = () => {
    current.abort();
    view = null;
  };

  /** Lo guardado. Sin conexión con la API se sigue igual, como si no hubiera nada. */
  const getSaved = (ficha: FichaRef): Promise<Ficha | null> =>
    catalogo.getFicha(ficha).catch(() => null);

  return {
    async open(wanted: FichaRef) {
      // Llega por IPC: el tipo no garantiza el valor.
      const ficha = fichaRef.parse(wanted);
      close();
      current = new AbortController();
      const { signal } = current;
      const show: DetailView["show"] = (detail) => {
        if (signal.aborted) return;
        opened.reading = detail.reading;
        onChange({ ficha, anime: null, progress: null, ...detail });
      };
      const opened: DetailView = { ficha, saved: null, reading: "pending", show };
      view = opened;

      opened.saved = await getSaved(ficha);
      if (signal.aborted) return;
      if (opened.saved) show({ anime: visto(opened.saved), reading: "pending" });
      const reading = await reader.readAnime(ficha, {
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

      const nuevo = onlyNew(saved, leido);
      show({ anime: merge(saved, nuevo), reading: "read" });
      await catalogo.saveFicha(ficha, nuevo);
      if (nuevo.episodios.length === 0 || signal.aborted) return;
      // La fecha de detección la pone la API.
      const updated = await getSaved(ficha);
      if (updated) show({ anime: visto(updated), reading: "read" });
    },
    /** El Catálogo tiene Episodios nuevos de esa Ficha, leídos aparte: si está a la vista, salen. */
    async refresh(ficha: FichaRef) {
      const opened = view;
      if (!opened || !isSameFicha(opened.ficha, ficha)) return;
      const updated = await getSaved(ficha);
      // Si lo recién leído no se pudo guardar, el Catálogo sabe menos que lo que está a la vista.
      if (!updated || (opened.reading === "read" && !updated.listed)) return;
      opened.saved = updated;
      opened.show({ anime: visto(updated), reading: opened.reading });
    },
    /** Deja de leer. Lo que ya se leyó se termina de subir. */
    close,
  };
}

interface DetailView {
  ficha: FichaRef;
  /** Lo que tiene de ella el Catálogo. */
  saved: Ficha | null;
  reading: AnimeDetail["reading"];
  /** Lo muestra, si no se ha cerrado. */
  show(detail: Pick<AnimeDetail, "reading"> & Partial<AnimeDetail>): void;
}

export const visto = (saved: Ficha | null): AnimeVisto | null =>
  saved && { ...saved, complete: saved.listed !== null };

/** Lo recién leído, solo con los Episodios que faltan en lo guardado: es lo que se sube. */
export function onlyNew(saved: Ficha | null, leido: FichaUpload): FichaUpload {
  const known = new Set(saved?.episodios.map(({ number }) => number));
  return { ...leido, episodios: leido.episodios.filter(({ number }) => !known.has(number)) };
}

/** Lo guardado con lo recién leído, que son solo los Episodios que faltaban. */
export function merge(saved: Ficha | null, { episodios, ...metadata }: FichaUpload): AnimeVisto {
  const added = episodios.map(({ number }) => ({ number, detectedAt: null }));
  return {
    title: metadata.title,
    imageUrl: metadata.imageUrl ?? saved?.imageUrl ?? null,
    description: metadata.description ?? saved?.description ?? null,
    // Como en la API: solo sin él vale el guardado.
    estado: metadata.estado === undefined ? saved?.estado : metadata.estado,
    complete: true,
    episodios: [...(saved?.episodios ?? []), ...added].sort((a, b) => a.number - b.number),
  };
}
