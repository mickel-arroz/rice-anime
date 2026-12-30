import {
  type ExpectedEpisodio,
  type Ficha,
  type FichaRef,
  type FichaUpload,
  fichaKey,
  fichaRef,
  isSameFicha,
} from "@rice-anime/shared";
import type { AnimeDetail, AnimeVisto, Pedido } from "../shared/sitios.ts";
import type { Catalogo } from "./catalogo.ts";
import { createTipos, lineaDeTiempo, type SearchComplemento } from "./relacionados.ts";
import type { Sitios } from "./sitios/sitios.ts";

interface AnimeDetailOptions {
  reader: Pick<Sitios, "readAnime"> & {
    readComplemento: SearchComplemento;
  };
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

  /** Los géneros de lo que ya se leyó desde que se abrió la app. Así, al volver a abrir uno, nada se mueve. */
  const generosLeidos = new Map<string, string[]>();

  const completeTipos = createTipos(reader.readComplemento);

  const close = () => {
    current.abort();
    view = null;
  };

  /** Lo guardado. Sin conexión con la API se sigue igual, como si no hubiera nada. */
  const getSaved = (ficha: FichaRef): Promise<Ficha | null> =>
    catalogo.getFicha(ficha).catch(() => null);

  return {
    async open(wanted: FichaRef, { isRetry }: Pedido = {}) {
      // Llega por IPC: el tipo no garantiza el valor.
      const ficha = fichaRef.parse(wanted);
      close();
      current = new AbortController();
      const { signal } = current;
      const opened: DetailView = {
        saved: null,
        detail: {
          ...{ ficha, anime: null, progress: null, reading: "pending" },
          ...{ generos: generosLeidos.get(fichaKey(ficha)) ?? null, relacionados: null },
        },
        show(changes) {
          if (signal.aborted) return;
          opened.detail = { ...opened.detail, progress: null, ...changes };
          onChange(opened.detail);
        },
      };
      const { show } = opened;
      view = opened;

      opened.saved = await getSaved(ficha);
      if (signal.aborted) return;
      if (opened.saved) show({ anime: visto(opened.saved) });
      const reading = await reader.readAnime(ficha, {
        known: opened.saved?.listed ?? null,
        ...{ signal, isRetry },
        // Con una lista guardada a la vista, por dónde va la lectura no le dice nada al Usuario.
        onProgress: (progress) => opened.saved?.listed || show({ progress }),
      });
      const { saved } = opened;
      if (reading.status === "cancelled") return;
      if (reading.status !== "read") return show({ reading: reading.status });
      if (!reading.value) return show({ reading: "missing" });
      const { ficha: leido, generos, relacionados } = reading.value;
      generosLeidos.set(fichaKey(ficha), generos);

      const nuevo = onlyNew(saved, leido);
      const abierto = { ...ficha, tipo: leido.tipo };
      const linea = lineaDeTiempo(abierto, relacionados, new Date().toISOString().slice(0, 10));
      show({ anime: merge(saved, nuevo), reading: "read", generos, relacionados: linea });
      const save = async () => {
        if (!hasChanges(saved, nuevo)) return;
        await catalogo.saveFicha(ficha, nuevo);
        if (nuevo.episodios.length === 0 || signal.aborted) return;
        // La fecha de detección la pone la API.
        const updated = await getSaved(ficha);
        if (updated) show({ anime: visto(updated) });
      };
      const complete = async () => {
        if (!linea) return;
        const relacionados = await completeTipos(linea, { ...ficha, title: leido.title }, signal);
        if (relacionados !== linea) show({ relacionados });
      };
      await Promise.all([save(), complete()]);
    },
    /** El Catálogo tiene Episodios nuevos de esa Ficha, leídos aparte: si está a la vista, salen. */
    async refresh(ficha: FichaRef) {
      const opened = view;
      if (!opened || !isSameFicha(opened.detail.ficha, ficha)) return;
      const updated = await getSaved(ficha);
      // Si lo recién leído no se pudo guardar, el Catálogo sabe menos que lo que está a la vista.
      if (!updated || (opened.detail.reading === "read" && !updated.listed)) return;
      opened.saved = updated;
      opened.show({ anime: visto(updated) });
    },
    /** Deja de leer. Lo que ya se leyó se termina de subir. */
    close,
  };
}

interface DetailView {
  /** Lo que tiene de esa Ficha el Catálogo. */
  saved: Ficha | null;
  /** Lo último que se mostró. */
  detail: AnimeDetail;
  /** Lo muestra con esos cambios, si no se ha cerrado. Por dónde va la lectura solo vale para esa vez. */
  show(changes: Partial<AnimeDetail>): void;
}

export const visto = (saved: Ficha | null): AnimeVisto | null =>
  saved && {
    ...saved,
    ...{ tipo: saved.tipo ?? null, estado: saved.estado ?? null },
    complete: saved.listed !== null,
  };

/** Lo recién leído, solo con los Episodios que faltan en lo guardado: es lo que se sube. */
export function onlyNew(saved: Ficha | null, leido: FichaUpload): FichaUpload {
  const known = new Set(saved?.episodios.map(({ number }) => number));
  return { ...leido, episodios: leido.episodios.filter(({ number }) => !known.has(number)) };
}

/**
 * Si lo recién leído, ya con `onlyNew`, dice algo que el Catálogo no tenga. Lo que una lectura no trae no cuenta,
 * porque tampoco borra lo guardado. Una sin Episodios cuenta siempre: puede ser ya de un Anime nuevo, y la API lo anota.
 */
export function hasChanges(saved: Ficha | null, leido: FichaUpload): boolean {
  if (!saved || leido.episodios.length > 0 || leido.listed?.count === 0) return true;
  const { title, imageUrl, listed, expected } = leido;
  // La API guarda los textos sin espacios alrededor.
  const description = leido.description?.trim();
  return (
    title.trim() !== saved.title ||
    (imageUrl !== null && imageUrl !== saved.imageUrl) ||
    (!!description && description !== saved.description) ||
    leido.tipo !== (saved.tipo ?? null) ||
    leido.estado !== (saved.estado ?? null) ||
    (listed !== undefined &&
      (listed.count !== saved.listed?.count || listed.last !== saved.listed.last)) ||
    (expected !== undefined && !isSameExpected(expected, saved.expected))
  );
}

const isSameExpected = (a: ExpectedEpisodio | null, b: Ficha["expected"]) =>
  a && b ? a.number === b.number && Date.parse(a.at) === Date.parse(b.at) : a === b;

/** Lo guardado con lo recién leído, que son solo los Episodios que faltaban. */
export function merge(saved: Ficha | null, { episodios, ...metadata }: FichaUpload): AnimeVisto {
  const added = episodios.map(({ number }) => ({ number, detectedAt: null }));
  return {
    title: metadata.title,
    ...{ tipo: metadata.tipo, estado: metadata.estado },
    imageUrl: metadata.imageUrl ?? saved?.imageUrl ?? null,
    description: metadata.description ?? saved?.description ?? null,

    complete: true,
    episodios: [...(saved?.episodios ?? []), ...added].sort((a, b) => a.number - b.number),
  };
}
