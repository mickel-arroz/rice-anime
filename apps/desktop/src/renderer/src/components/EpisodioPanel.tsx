import { isSpecial } from "@rice-anime/shared";
import { useEffect, useRef, useState } from "react";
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
  isUpdating?: boolean;
  /** Son solo los que se conocen: la lista de jkanime nunca se ha leído completa. */
  isPartial?: boolean;
  /** El Episodio de inicio; `null` si se está eligiendo y todavía no hay ninguno. */
  start?: number | null | undefined;
  /** Si está, se elige el Episodio de inicio pulsando su casilla. */
  onPick?: ((number: number) => void) | undefined;
}

/** Los Episodios de un Anime: una casilla por cada uno, por tramos si son muchos. */
export function EpisodioPanel(props: EpisodioPanelProps) {
  const { episodios, isUpdating = false, isPartial = false, start, onPick } = props;
  const now = useNow();
  /** `null`: el último tramo, aunque la lista crezca. */
  const [chosen, setChosen] = useState<number | null>(null);
  const ranges = episodioRanges(episodios);
  const index = Math.min(chosen ?? Number.POSITIVE_INFINITY, ranges.length - 1);
  const shown = ranges[index]?.episodios ?? [];
  const detected = lastDetection(episodios);
  const cellClass = (number: number) =>
    [
      styles.cell,
      isSpecial(number) && styles.special,
      typeof start === "number" && number >= start && styles.included,
      number === start && styles.start,
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <section className={styles.panel} aria-label="Episodios">
      <div className={styles.head}>
        <p>
          {isPartial && "Solo conocemos "}
          {countText(episodios.length)}
          {detected &&
            !isPartial &&
            `, el último detectado ${momentText(detected, now).toLowerCase()}`}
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
      {onPick ? (
        <StartPicker
          episodios={shown}
          cellClass={cellClass}
          start={start ?? null}
          onPick={(number) => {
            // Si aparecen más Episodios, lo elegido sigue a la vista.
            setChosen(index);
            onPick(number);
          }}
        />
      ) : (
        <ul className={styles.cells}>
          {shown.map((episodio) => (
            <li key={episodio.number} className={cellClass(episodio.number)}>
              <span className="visually-hidden">
                {episodioName(episodio.number)}
                {episodio.number === start && ", Episodio de inicio"}
              </span>
              <span aria-hidden="true">{episodioLabel(episodio.number)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.legend} aria-hidden="true">
        {start !== undefined && (
          <>
            <span>
              <span className={`${styles.swatch} ${styles.start}`} />
              Episodio de inicio
            </span>
            <span>
              <span className={`${styles.swatch} ${styles.included}`} />
              Se descargará
            </span>
          </>
        )}
        {shown.some(({ number }) => isSpecial(number)) && (
          <span>
            <span className={`${styles.swatch} ${styles.special}`} />
            Episodio especial
          </span>
        )}
      </p>
    </section>
  );
}

const episodioName = (number: number) =>
  `Episodio ${number}${isSpecial(number) ? ", especial" : ""}`;

interface StartPickerProps {
  episodios: EpisodioVisto[];
  cellClass: (number: number) => string;
  start: number | null;
  onPick: (number: number) => void;
}

/**
 * Las casillas como botones de opción: se elige una, con el ratón o con las flechas, y el teclado
 * no tiene que pasar por todas para llegar al pie.
 */
function StartPicker({ episodios, cellClass, start, onPick }: StartPickerProps) {
  const group = useRef<HTMLDivElement>(null);

  // El botón "Estoy viendo" desaparece al empezar a elegir: el foco sigue en lo que se pregunta.
  useEffect(() => {
    const enabled = "input:not(:disabled)";
    const input =
      group.current?.querySelector<HTMLInputElement>(`${enabled}:checked`) ??
      group.current?.querySelector<HTMLInputElement>(enabled);
    input?.focus();
  }, []);

  return (
    <div
      ref={group}
      className={styles.cells}
      role="radiogroup"
      aria-label="¿Desde qué Episodio lo descargamos?"
    >
      {episodios.map(({ number }) => (
        <label key={number} className={cellClass(number)}>
          <input
            type="radio"
            name="episodio-de-inicio"
            className={styles.radio}
            aria-label={episodioName(number)}
            checked={number === start}
            disabled={isSpecial(number)}
            onChange={() => onPick(number)}
          />
          <span aria-hidden="true">{episodioLabel(number)}</span>
        </label>
      ))}
    </div>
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
