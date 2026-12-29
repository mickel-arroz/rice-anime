import { fichaKey } from "@rice-anime/shared";
import { useState } from "react";
import { type EpisodioRef, isSameEpisodio } from "../../../shared/descargas.ts";
import { firstOf } from "../en-esta-pc.ts";
import type { TableroRow } from "../tablero.ts";
import { CasillaButton, CasillaLegend } from "./Casilla.tsx";
import type { DescargasContext } from "./DescargaButton.tsx";
import styles from "./DescargasBoard.module.css";
import { EnEstaPcInspection } from "./Inspection.tsx";
import { Button } from "./ui/Button.tsx";
import { ShortTitle } from "./ui/ShortTitle.tsx";

interface DescargasBoardProps {
  rows: TableroRow[];
  context: DescargasContext;
  onOpenAnime: (anime: TableroRow) => void;
}

/**
 * El tablero: una fila por Anime. Pulsar una casilla dice, bajo su fila, qué es de ese Episodio. Pulsarla otra vez lo
 * cierra.
 */
export function DescargasBoard({ rows, context, onOpenAnime }: DescargasBoardProps) {
  /** `undefined` hasta que se pulsa alguna; `null`, ninguna. */
  const [chosen, setChosen] = useState<EpisodioRef | null>();
  const selected = chosen === undefined ? firstChanged(rows) : chosen;
  return (
    <div className={styles.board}>
      <div className={styles.legend}>
        <CasillaLegend
          states={rows.flatMap(({ cells }) => cells.map(({ state }) => state))}
          hasStart={rows.some(({ startEpisodio, cells }) =>
            cells.some(({ number }) => number === startEpisodio),
          )}
        />
      </div>
      <ul>
        {rows.map((row) => {
          const { sitio, slug, title, startEpisodio, cells, summary } = row;
          // Puede salir del tablero mientras está elegido.
          const inspected =
            selected &&
            cells.find(({ number }) => isSameEpisodio(selected, { sitio, slug, number }));
          return (
            <li key={fichaKey(row)} className={styles.row}>
              <div>
                <h3 className="plain-title">
                  <Button variant="plain" onClick={() => onOpenAnime(row)}>
                    <ShortTitle>{title}</ShortTitle>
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
                    onSelect={() =>
                      setChosen(number === inspected?.number ? null : { sitio, slug, number })
                    }
                  />
                ))}
              </div>
              {inspected && (
                <div tabIndex={-1} className={styles.inspect}>
                  <EnEstaPcInspection
                    ficha={row}
                    episodio={inspected}
                    context={context}
                    onAct={() => setChosen({ sitio, slug, number: inspected.number })}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Un archivo que cambió no se avisa en ningún otro sitio: el tablero se abre en él. */
function firstChanged(rows: TableroRow[]): EpisodioRef | null {
  for (const { sitio, slug, cells } of rows) {
    const found = firstOf(cells, ["changed"]);
    if (found) return { sitio, slug, number: found.number };
  }
  return null;
}
