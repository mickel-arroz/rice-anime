import { type ReactNode, useState } from "react";
import type { DescargaExitosa } from "../../../shared/descargas.ts";
import { momentText } from "../dates.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import { falloInfo } from "../fallos.ts";
import type { TableroCell, TableroRow } from "../tablero.ts";
import { useNow } from "../useNow.ts";
import { CasillaButton, CasillaLegend, casillaNames } from "./Casilla.tsx";
import styles from "./DescargasBoard.module.css";

interface DescargasBoardProps {
  rows: TableroRow[];
  /** Lo que se dice de la que está en curso. */
  enCurso: EnCursoInfo | null;
  system: string;
  /** El botón de un Episodio, si hay algo que hacer. */
  actionOf: (row: TableroRow, cell: TableroCell) => ReactNode;
  onOpenAnime: (anime: TableroRow) => void;
}

/** El tablero: una fila por Anime. Pulsar una casilla dice, bajo su fila, qué es de ese Episodio. */
export function DescargasBoard(props: DescargasBoardProps) {
  const { rows, enCurso, system, actionOf, onOpenAnime } = props;
  const [selected, setSelected] = useState<{ slug: string; number: number } | null>(null);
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
                    percent={state === "downloading" && enCurso ? enCurso.percent : null}
                    isStart={number === startEpisodio}
                    isSelected={inspected ? number === inspected.number : false}
                    onSelect={() => setSelected({ slug, number })}
                  />
                ))}
              </div>
              {inspected && (
                <Inspection
                  cell={inspected}
                  enCurso={enCurso}
                  system={system}
                  action={actionOf(row, inspected)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <CasillaLegend states={states} />
    </div>
  );
}

interface InspectionProps {
  cell: TableroCell;
  /** Cómo va la Descarga en curso. */
  enCurso: EnCursoInfo | null;
  system: string;
  action: ReactNode;
}

/** Qué es de un Episodio. */
function Inspection({ cell, enCurso, system, action }: InspectionProps) {
  const { number, state, descarga, fallida } = cell;
  const fallo = fallida && falloInfo(fallida, system);
  const progress = state === "downloading" ? enCurso : null;
  const warning = progress?.warning ?? fallo?.title;
  return (
    <div className={styles.inspect}>
      <div>
        <p role="status">
          <strong className={warning && progress?.tone !== "action" ? styles.warning : undefined}>
            Episodio {number}. {warning ?? casillaNames[state]}
          </strong>{" "}
          {state === "queued" && "Baja en cuanto terminen los anteriores."}
          {state === "cancelled" && "La cancelaste. No se baja sola otra vez."}
          {fallo?.text}
          {descarga && <Downloaded descarga={descarga} />}
        </p>
        {/* Fuera del aviso: los lectores de pantalla dirían cada porcentaje. */}
        {progress && <p>{progress.stage}</p>}
      </div>
      {action}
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
