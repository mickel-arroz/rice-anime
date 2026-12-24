import type { CSSProperties } from "react";
import { episodioLabel } from "../episodios.ts";
import styles from "./Casilla.module.css";

/** Qué es de un Episodio en esta PC. Cada aspecto tiene un solo significado. */
export type CasillaState = "queued" | "downloading" | "downloaded" | "failed" | "cancelled";

/** El estado, como lo dicen los lectores de pantalla y el texto de un Episodio elegido. */
export const casillaNames: Record<CasillaState, string> = {
  downloaded: "Descargado",
  downloading: "Bajando",
  queued: "En cola",
  failed: "Descarga fallida",
  cancelled: "Descarga cancelada",
};

/** Los de la leyenda, en su orden. */
const legendNames: Record<CasillaState, string> = {
  ...casillaNames,
  failed: "Falló",
  cancelled: "Cancelada",
};

interface CasillaProps {
  number: number;
  state: CasillaState;
  /** Es el Episodio de inicio: una barra a la izquierda, que se suma a cualquier estado. */
  isStart?: boolean;
  /** Cuánto lleva la que baja, de 0 a 100. Si no se sabe, no se llena: pulsa. */
  percent?: number | null;
  /** Para darle un tamaño donde no lo pone una cuadrícula. */
  className?: string | undefined;
}

/** La casilla de un Episodio: el sitio para un archivo, que se llena cuando está en esta PC. */
export function Casilla(props: CasillaProps) {
  return (
    <span {...casillaLook(props)}>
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
    <button type="button" {...casillaLook(props)} aria-pressed={isSelected} onClick={onSelect}>
      <CasillaText {...props} />
    </button>
  );
}

function casillaLook({ number, state, isStart, percent = null, className }: CasillaProps) {
  const label = episodioLabel(number);
  const isWorking = state === "downloading" && percent === null;
  const classes = [
    styles.cell,
    styles[state],
    isStart && styles.start,
    isWorking && styles.working,
    className,
  ];
  return {
    className: classes.filter(Boolean).join(" "),
    // El relleno repite el número, con el color que se lee sobre él.
    ...(state === "downloading" && {
      "data-label": label,
      style: { "--percent": `${percent ?? 0}%` } as CSSProperties,
    }),
  };
}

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
export function CasillaLegend({ states }: { states: ReadonlySet<CasillaState> }) {
  const shown = (Object.keys(legendNames) as CasillaState[]).filter((state) => states.has(state));
  return (
    <p className={styles.legend} aria-hidden="true">
      {shown.map((state) => (
        <span key={state}>
          <span className={`${styles.cell} ${styles[state]} ${styles.swatch}`} />
          {legendNames[state]}
        </span>
      ))}
    </p>
  );
}
