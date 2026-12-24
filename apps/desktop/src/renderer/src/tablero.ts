import type { DescargaExitosa, DescargasState } from "../../shared/descargas.ts";
import type { CasillaState } from "./components/Casilla.tsx";

export interface TableroCell {
  number: number;
  state: CasillaState;
  /** La exitosa, si ya bajó. */
  descarga?: DescargaExitosa;
}

export interface TableroRow {
  slug: string;
  title: string;
  startEpisodio: number;
  /** De menor a mayor. */
  cells: TableroCell[];
  /** "1 bajando, 1 en cola", o "Al día". */
  summary: string;
}

/**
 * Las filas del tablero: el Anime que está bajando, los de la cola en su orden, y después los de
 * actividad más reciente.
 */
export function tableroRows({
  current,
  cola,
  recent,
}: Pick<DescargasState, "current" | "cola" | "recent">): TableroRow[] {
  const rows = new Map<string, Omit<TableroRow, "summary">>();
  const add = (
    { slug, title, startEpisodio }: Pick<TableroRow, "slug" | "title" | "startEpisodio">,
    cell: TableroCell,
  ) => {
    const row = rows.get(slug) ?? { slug, title, startEpisodio, cells: [] };
    rows.set(slug, row);
    if (!row.cells.some(({ number }) => number === cell.number)) row.cells.push(cell);
  };
  if (current) add(current, { number: current.number, state: "downloading" });
  for (const anime of cola ?? []) {
    for (const number of anime.episodios) add(anime, { number, state: "queued" });
  }
  for (const descarga of recent) {
    add(descarga, { number: descarga.number, state: "downloaded", descarga });
  }
  return [...rows.values()].map(({ cells, ...anime }) => ({
    ...anime,
    cells: cells.toSorted((a, b) => a.number - b.number),
    summary: summaryOf(cells),
  }));
}

function summaryOf(cells: TableroCell[]) {
  const count = (state: CasillaState) => cells.filter((cell) => cell.state === state).length;
  const [downloading, queued] = [count("downloading"), count("queued")];
  const parts = [downloading && `${downloading} bajando`, queued && `${queued} en cola`];
  return parts.filter(Boolean).join(", ") || "Al día";
}
