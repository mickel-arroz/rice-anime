import type { DescargaExitosa, DescargaFallida, DescargasState } from "../../shared/descargas.ts";
import type { CasillaState } from "./components/Casilla.tsx";

export interface TableroCell {
  number: number;
  state: CasillaState;
  /** La exitosa, si ya bajó. */
  descarga?: DescargaExitosa;
  /** La fallida, si falló. */
  fallida?: DescargaFallida;
}

export interface TableroRow {
  slug: string;
  title: string;
  startEpisodio: number | null;
  /** De menor a mayor. */
  cells: TableroCell[];
  /** "1 bajando, 2 fallaron", o "Al día". */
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
  fallidas,
  canceladas,
}: Pick<DescargasState, "current" | "cola" | "recent" | "fallidas" | "canceladas">): TableroRow[] {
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
  const finished = [
    ...recent.map((descarga) => ({
      ...descarga,
      cell: { state: "downloaded", descarga } as const,
    })),
    ...fallidas.map((fallida) => ({ ...fallida, cell: { state: "failed", fallida } as const })),
    ...canceladas.map((cancelada) => ({ ...cancelada, cell: { state: "cancelled" } as const })),
  ];
  // Fechas ISO: por texto quedan en orden.
  for (const { cell, ...episodio } of finished.toSorted((a, b) =>
    b.finishedAt.localeCompare(a.finishedAt),
  )) {
    add(episodio, { number: episodio.number, ...cell });
  }
  return [...rows.values()].map(({ cells, ...anime }) => ({
    ...anime,
    cells: cells.toSorted((a, b) => a.number - b.number),
    summary: summaryOf(cells),
  }));
}

/** Cómo se cuentan, en singular y en plural. */
const counted: Partial<Record<CasillaState, [one: string, many: string]>> = {
  downloading: ["bajando", "bajando"],
  queued: ["en cola", "en cola"],
  failed: ["falló", "fallaron"],
  cancelled: ["cancelada", "canceladas"],
};

export const countText = (state: CasillaState, count: number) =>
  `${count} ${counted[state]?.[count === 1 ? 0 : 1]}`;

function summaryOf(cells: TableroCell[]) {
  const parts = (Object.keys(counted) as CasillaState[]).flatMap((state) => {
    const count = cells.filter((cell) => cell.state === state).length;
    return count > 0 ? [countText(state, count)] : [];
  });
  return parts.join(", ") || "Al día";
}
