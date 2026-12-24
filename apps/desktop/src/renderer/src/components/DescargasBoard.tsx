import { useState } from "react";
import type { DescargaEnCurso, DescargaExitosa } from "../../../shared/descargas.ts";
import { momentText } from "../dates.ts";
import { enCursoInfo } from "../descarga-en-curso.ts";
import type { TableroCell, TableroRow } from "../tablero.ts";
import { useNow } from "../useNow.ts";
import { CasillaButton, CasillaLegend, casillaNames } from "./Casilla.tsx";
import styles from "./DescargasBoard.module.css";

interface DescargasBoardProps {
  rows: TableroRow[];
  current: DescargaEnCurso | null;
  needsVerification: boolean;
  onOpenAnime: (anime: TableroRow) => void;
}

/** El tablero: una fila por Anime. Pulsar una casilla dice, bajo su fila, qué es de ese Episodio. */
export function DescargasBoard(props: DescargasBoardProps) {
  const { rows, current, needsVerification, onOpenAnime } = props;
  const [selected, setSelected] = useState<{ slug: string; number: number } | null>(null);
  const info = current && enCursoInfo(current, needsVerification);
  const states = new Set(rows.flatMap(({ cells }) => cells.map(({ state }) => state)));
  const legend = (["downloaded", "downloading", "queued"] as const).filter((state) =>
    states.has(state),
  );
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
                  <button type="button" onClick={() => onOpenAnime(row)}>
                    {title}
                  </button>
                </h3>
                {summary}
              </div>
              <div className={styles.cells}>
                {cells.map(({ number, state }) => (
                  <CasillaButton
                    key={number}
                    number={number}
                    state={state}
                    percent={state === "downloading" && info ? info.percent : null}
                    isStart={number === startEpisodio}
                    isSelected={inspected ? number === inspected.number : false}
                    onSelect={() => setSelected({ slug, number })}
                  />
                ))}
              </div>
              {inspected && <Inspection cell={inspected} progress={info?.stage} />}
            </li>
          );
        })}
      </ul>
      <CasillaLegend states={legend} />
    </div>
  );
}

/** Qué es de un Episodio. `progress` es cómo va la Descarga en curso. */
function Inspection({ cell, progress }: { cell: TableroCell; progress: string | undefined }) {
  const { number, state, descarga } = cell;
  return (
    <div className={styles.inspect}>
      <p role="status">
        <strong>
          Episodio {number}. {casillaNames[state]}
        </strong>{" "}
        {state === "queued" && "Baja en cuanto terminen los anteriores."}
        {descarga && <Downloaded descarga={descarga} />}
      </p>
      {/* Fuera del aviso: los lectores de pantalla dirían cada porcentaje. */}
      {state === "downloading" && <p>{progress}</p>}
    </div>
  );
}

function Downloaded({ descarga }: { descarga: DescargaExitosa }) {
  const now = useNow();
  const moment = momentText(new Date(descarga.finishedAt), now);
  const text = descarga.alreadyOnDisk
    ? "Ya estaba en el disco"
    : `Bajó ${moment.charAt(0).toLowerCase()}${moment.slice(1)}`;
  return `${text}. ${descarga.path}`;
}
