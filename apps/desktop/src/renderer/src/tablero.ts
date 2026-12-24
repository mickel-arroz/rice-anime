import type { EpisodioDescarga } from "../../shared/descargas.ts";
import { attentionText, type EnEstaPc, enEstaPc, type Fuentes } from "./en-esta-pc.ts";

/** Cuántos ya descargados se ven de cada Anime. El resto está en su Detalle. */
const downloadedCount = 8;

export interface TableroRow {
  slug: string;
  title: string;
  startEpisodio: number | null;
  /** De menor a mayor. */
  cells: EnEstaPc[];
  /** "1 bajando, 2 fallaron", o "Al día". */
  summary: string;
}

/**
 * Las filas del tablero: el Anime que está bajando, los de la cola en su orden, y después los de
 * actividad más reciente.
 */
export function tableroRows(fuentes: Fuentes): TableroRow[] {
  const { current, cola, exitosas, fallidas, canceladas } = fuentes;
  const animes = new Map<string, Pick<EpisodioDescarga, "slug" | "title" | "startEpisodio">>();
  // Fechas ISO: por texto quedan en orden.
  const terminadas = [...exitosas, ...fallidas, ...canceladas].toSorted((a, b) =>
    b.finishedAt.localeCompare(a.finishedAt),
  );
  for (const { slug, title, startEpisodio } of [
    ...(current ? [current] : []),
    ...(cola ?? []),
    ...terminadas,
  ]) {
    if (!animes.has(slug)) animes.set(slug, { slug, title, startEpisodio });
  }
  return [...animes.values()].map((anime) => {
    const all = [...enEstaPc(anime.slug, fuentes).values()].sort((a, b) => a.number - b.number);
    const downloaded = all.filter((one) => one.state === "downloaded" && !one.fallida);
    const hidden = new Set(downloaded.slice(0, -downloadedCount));
    return {
      ...anime,
      cells: all.filter((one) => !hidden.has(one)),
      summary: attentionText(all) || "Al día",
    };
  });
}
