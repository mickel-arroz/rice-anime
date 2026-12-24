import { episodioLabel } from "../episodios.ts";
import styles from "./Casilla.module.css";

/** Qué es de un Episodio en esta PC. Cada aspecto tiene un solo significado. */
export type CasillaState = "queued";

/** El estado, como lo dicen la leyenda y los lectores de pantalla. */
export const casillaNames: Record<CasillaState, string> = { queued: "En cola" };

interface CasillaProps {
  number: number;
  state: CasillaState;
  /** Es el Episodio de inicio: una barra a la izquierda, que se suma a cualquier estado. */
  isStart?: boolean;
  /** Para darle un tamaño donde no lo pone una cuadrícula. */
  className?: string | undefined;
}

/** La casilla de un Episodio: el sitio para un archivo, que se llena cuando está en esta PC. */
export function Casilla(props: CasillaProps) {
  return (
    <span className={casillaClass(props)}>
      <CasillaText {...props} />
    </span>
  );
}

interface CasillaButtonProps extends CasillaProps {
  isSelected: boolean;
  onSelect: () => void;
}

/** La misma, que se pulsa para ver qué pasó con ese Episodio. */
export function CasillaButton({ isSelected, onSelect, ...props }: CasillaButtonProps) {
  return (
    <button
      type="button"
      className={casillaClass(props)}
      aria-pressed={isSelected}
      onClick={onSelect}
    >
      <CasillaText {...props} />
    </button>
  );
}

const casillaClass = ({ state, isStart, className }: CasillaProps) =>
  [styles.cell, styles[state], isStart && styles.start, className].filter(Boolean).join(" ");

function CasillaText({ number, state, isStart }: CasillaProps) {
  return (
    <>
      <span className="visually-hidden">
        Episodio {number}, {casillaNames[state]}
        {isStart && ", Episodio de inicio"}
      </span>
      <span aria-hidden="true">{episodioLabel(number)}</span>
    </>
  );
}

/** Qué significa cada aspecto. Solo los estados que hay a la vista. */
export function CasillaLegend({ states }: { states: Iterable<CasillaState> }) {
  return (
    <p className={styles.legend} aria-hidden="true">
      {[...states].map((state) => (
        <span key={state}>
          <span className={`${styles.cell} ${styles[state]} ${styles.swatch}`} />
          {casillaNames[state]}
        </span>
      ))}
    </p>
  );
}
