import { useState } from "react";
import type { EpisodioVisto } from "../../../shared/jkanime.ts";
import { momentText } from "../dates.ts";
import { episodioLabel, episodioRanges, lastDetection } from "../episodios.ts";
import { useNow } from "../useNow.ts";
import styles from "./EpisodioPanel.module.css";
import { Skeleton } from "./Skeleton.tsx";

interface EpisodioPanelProps {
  /** De menor a mayor número. */
  episodios: EpisodioVisto[];
  /** Todavía se comprueba si jkanime tiene más. */
  isUpdating: boolean;
}

/** Los Episodios de un Anime: una casilla por cada uno, por tramos si son muchos. */
export function EpisodioPanel({ episodios, isUpdating }: EpisodioPanelProps) {
  const now = useNow();
  /** `null`: el último tramo, aunque la lista crezca. */
  const [chosen, setChosen] = useState<number | null>(null);
  const ranges = episodioRanges(episodios);
  const index = Math.min(chosen ?? Number.POSITIVE_INFINITY, ranges.length - 1);
  const shown = ranges[index]?.episodios ?? [];
  const detected = lastDetection(episodios);

  return (
    <section className={styles.panel} aria-label="Episodios">
      <div className={styles.head}>
        <p>
          {countText(episodios.length)}
          {detected && `, el último detectado ${momentText(detected, now).toLowerCase()}`}
          {isUpdating && (
            <span role="status" className={styles.updating}>
              Buscando más en jkanime
            </span>
          )}
        </p>
        {ranges.length > 1 && (
          <select
            aria-label="Tramo de Episodios"
            value={index}
            onChange={(event) => setChosen(Number(event.target.value))}
          >
            {ranges.map(({ label }, value) => (
              <option key={label} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </div>
      <ul className={styles.cells}>
        {shown.map(({ number, special }) => (
          <li key={number} className={`${styles.cell} ${special ? styles.special : ""}`}>
            <span className="visually-hidden">
              Episodio {number}
              {special && ", especial"}
            </span>
            <span aria-hidden="true">{episodioLabel(number)}</span>
          </li>
        ))}
      </ul>
      {shown.some(({ special }) => special) && (
        <p className={styles.legend} aria-hidden="true">
          <span className={`${styles.swatch} ${styles.special}`} />
          Episodio especial
        </p>
      )}
    </section>
  );
}

function countText(count: number) {
  if (count === 0) return "Todavía no tiene Episodios";
  return count === 1 ? "1 Episodio" : `${count} Episodios`;
}

/** El mismo hueco mientras se leen los Episodios de un Anime sin guardar. */
export function EpisodioPanelLoading({ read, total }: { read: number; total: number | null }) {
  return (
    <section className={styles.panel} aria-label="Episodios" aria-busy="true">
      <p className={styles.head} role="status">
        {/* Solo se anuncia al empezar: son muchas páginas seguidas. */}
        Leyendo Episodios
        {total !== null && (
          <span aria-hidden="true">
            {read} de {total}
          </span>
        )}
      </p>
      <Skeleton height={150} />
    </section>
  );
}
