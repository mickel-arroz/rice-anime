import { useState } from "react";
import { firstOf } from "../en-esta-pc.ts";
import type { TableroRow } from "../tablero.ts";
import { CasillaButton, CasillaLegend } from "./Casilla.tsx";
import type { DescargasContext } from "./DescargaButton.tsx";
import styles from "./DescargasBoard.module.css";
import { EnEstaPcInspection } from "./Inspection.tsx";
import { Button } from "./ui/Button.tsx";

interface DescargasBoardProps {
  rows: TableroRow[];
  context: DescargasContext;
  onOpenAnime: (anime: TableroRow) => void;
}

/** El tablero: una fila por Anime. Pulsar una casilla dice, bajo su fila, qué es de ese Episodio. */
export function DescargasBoard({ rows, context, onOpenAnime }: DescargasBoardProps) {
  const [chosen, setChosen] = useState<{ slug: string; number: number } | null>(null);
  const selected = chosen ?? firstProblem(rows);
  const states = new Set(rows.flatMap(({ cells }) => cells.map(({ state }) => state)));
  return (
    <div className={styles.board}>
      <ul>
        {rows.map((row) => {
          const { slug, title, startEpisodio, cells, summary } = row;
          // Puede salir del tablero mientras está elegido.
          const inspected =
            selected?.slug === slug && cells.find(({ number }) => number === selected.number);
          return (
            <li key={slug} className={styles.row}>
              <div>
                <h3>
                  <Button variant="plain" onClick={() => onOpenAnime(row)}>
                    {title}
                  </Button>
                </h3>
                {summary}
              </div>
              <div className={styles.cells}>
                {cells.map(({ number, state }) => (
                  <CasillaButton
                    key={number}
                    number={number}
                    state={state}
                    percent={context.enCurso?.percent ?? null}
                    isStart={number === startEpisodio}
                    isSelected={inspected ? number === inspected.number : false}
                    onSelect={() => setChosen({ slug, number })}
                  />
                ))}
              </div>
              {inspected && (
                <div tabIndex={-1} className={styles.inspect}>
                  <EnEstaPcInspection
                    slug={slug}
                    episodio={inspected}
                    context={context}
                    onAct={() => setChosen({ slug, number: inspected.number })}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <CasillaLegend states={states} />
    </div>
  );
}

/** Lo que ya no está como se bajó no se avisa en ningún otro sitio: el tablero se abre en ello. */
function firstProblem(rows: TableroRow[]) {
  for (const { slug, cells } of rows) {
    const found = firstOf(cells, ["missing", "changed"]);
    if (found) return { slug, number: found.number };
  }
  return null;
}
