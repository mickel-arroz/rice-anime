import styles from "./EpisodeGrid.module.css";

/** Estado con el que se pinta la casilla de un Episodio. */
type CellState = "downloaded" | "new" | "pending";

const cells = Array.from({ length: 48 }, (_, index) => {
  const number = index + 1;
  const state: CellState = number < 38 ? "downloaded" : number === 38 ? "new" : "pending";
  return { label: String(number).padStart(2, "0"), state };
});

const legend: { state: CellState; label: string }[] = [
  { state: "downloaded", label: "Descargado" },
  { state: "new", label: "Nuevo, bajando" },
  { state: "pending", label: "Aún no sale" },
];

/** Imagen de la app: una cuadrícula de muestra donde cada casilla numerada es un Episodio. */
export function EpisodeGrid() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {cells.map(({ label, state }) => (
        <div key={label} className={`${styles.cell} ${styles[state]}`}>
          {label}
        </div>
      ))}
    </div>
  );
}

/** La cuadrícula apagada, sin números, mientras se espera algo. */
export function WaitingEpisodeGrid() {
  return (
    <div className={`${styles.grid} ${styles.waitingGrid}`} aria-hidden="true">
      {cells.map(({ label }) => (
        <div key={label} className={`${styles.cell} ${styles.waiting}`} />
      ))}
    </div>
  );
}

const emptyCells = Array.from({ length: 24 }, (_, index) => index);

/** La cuadrícula sin Episodios: solo los bordes, para cuando todavía no hay nada que mostrar. */
export function EmptyEpisodeGrid() {
  return (
    <div className={styles.emptyGrid} aria-hidden="true">
      {emptyCells.map((cell) => (
        <div key={cell} className={styles.emptyCell} />
      ))}
    </div>
  );
}

/** Explica qué significa cada tipo de casilla de `EpisodeGrid`. */
export function EpisodeLegend() {
  return (
    <div className={styles.legend}>
      {legend.map(({ state, label }) => (
        <span key={state} className={styles.legendItem}>
          <span className={`${styles.swatch} ${styles[state]}`} />
          {label}
        </span>
      ))}
    </div>
  );
}
