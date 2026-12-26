import { Casilla, CasillaLegend, type CasillaState } from "./Casilla.tsx";
import styles from "./EpisodioGrid.module.css";

const cells = Array.from({ length: 48 }, (_, index) => {
  const number = index + 1;
  const state: CasillaState =
    number < 38 ? "downloaded" : number === 38 ? "downloading" : "upcoming";
  return { number, state };
});
const states = new Set(cells.map(({ state }) => state));

/** Imagen de la app: una cuadrícula de muestra donde cada casilla numerada es un Episodio. */
export function EpisodioGrid() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {cells.map(({ number, state }) => (
        <Casilla key={number} number={number} state={state} percent={46} className={styles.cell} />
      ))}
    </div>
  );
}

/** La cuadrícula apagada, sin números, mientras se espera algo. */
export function WaitingEpisodioGrid() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {cells.map(({ number }) => (
        <div key={number} className={`${styles.cell} ${styles.waiting}`} />
      ))}
    </div>
  );
}

const emptyCells = Array.from({ length: 24 }, (_, index) => index);

/** La cuadrícula sin Episodios: solo los bordes, para cuando todavía no hay nada que mostrar. */
export function EmptyEpisodioGrid() {
  return (
    <div className={styles.emptyGrid} aria-hidden="true">
      {emptyCells.map((cell) => (
        <div key={cell} className={styles.emptyCell} />
      ))}
    </div>
  );
}

/** Explica qué significa cada tipo de casilla de `EpisodioGrid`. */
export function EpisodioLegend() {
  return (
    <div className={styles.legend}>
      <CasillaLegend states={states} names={{ downloading: "Nuevo, bajando" }} />
    </div>
  );
}
