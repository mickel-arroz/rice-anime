import type { CSSProperties, ReactNode } from "react";
import type { EnEstaPcState } from "../en-esta-pc.ts";
import { episodioLabel } from "../episodios.ts";
import styles from "./Casilla.module.css";

/** Qué es de un Episodio. Cada aspecto tiene un solo significado. */
export type CasillaState =
  | EnEstaPcState
  /** No se descarga: anterior al de inicio, o de un Anime sin seguir. */
  | "off"
  | "special"
  /** Aún no sale. */
  | "upcoming";

/** El estado, como lo dicen los lectores de pantalla y el texto de un Episodio elegido. */
export const casillaNames: Record<CasillaState, string> = {
  downloaded: "Descargado",
  downloading: "Bajando",
  queued: "En cola",
  apart: "Te espera",
  failed: "Descarga fallida",
  missing: "No está en la carpeta",
  changed: "El archivo cambió",
  cancelled: "Descarga cancelada",
  off: "No se descarga",
  special: "especial",
  upcoming: "Aún no sale",
};

/** Los de la leyenda, en su orden. Una casilla apagada se explica sola. */
const legendNames: Partial<Record<CasillaState, string>> = {
  downloaded: casillaNames.downloaded,
  downloading: casillaNames.downloading,
  queued: casillaNames.queued,
  apart: casillaNames.apart,
  failed: "Falló",
  missing: casillaNames.missing,
  changed: casillaNames.changed,
  cancelled: "Cancelada",
  special: "Especial",
  upcoming: casillaNames.upcoming,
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
  /** Una por cada otro Dispositivo: si allí se descargó, o `null` si no se sabe. */
  marcas?: { id: string; isFilled: boolean | null }[];
  /** Los otros Dispositivos que lo tienen: "Laptop y PC del cuarto". */
  alsoIn?: string;
  onSelect: () => void;
}

/** La misma, que se pulsa para ver qué pasó con ese Episodio. */
export function CasillaButton(props: CasillaButtonProps) {
  const { isSelected, marcas = [], alsoIn = "", onSelect, ...casilla } = props;
  const look = casillaLook(casilla);
  return (
    // biome-ignore lint/correctness/noRestrictedElements: su aspecto es el de la casilla, no el de un botón.
    <button
      type="button"
      {...look}
      className={`${look.className} ${marcas.length > 0 ? styles.marked : ""}`}
      aria-pressed={isSelected}
      onClick={onSelect}
    >
      <CasillaText {...casilla} alsoIn={alsoIn} />
      {marcas.length > 0 && (
        <span className={styles.marcas} aria-hidden="true">
          {marcas.map(({ id, isFilled }) => (
            <Marca key={id} isFilled={isFilled} />
          ))}
        </span>
      )}
    </button>
  );
}

/** Lo de un Episodio en otro Dispositivo: rellena si allí se descargó. Sin saberlo, solo ocupa su sitio. */
export function Marca({ isFilled }: { isFilled: boolean | null }) {
  const look = isFilled === null ? styles.unknown : isFilled ? styles.filled : styles.hollow;
  return <span className={`${styles.marca} ${look}`} />;
}

interface CasillaOptionProps extends CasillaProps {
  /** El grupo de opciones. */
  name: string;
  disabled: boolean;
  onPick: () => void;
}

/** La misma, como opción de un grupo: la elegida es el Episodio de inicio. */
export function CasillaOption({ name, disabled, onPick, ...props }: CasillaOptionProps) {
  const { number, state, isStart = false } = props;
  return (
    <label {...casillaLook(props)}>
      {/* biome-ignore lint/correctness/noRestrictedElements: no se ve, solo la casilla que lo rodea. */}
      <input
        type="radio"
        name={name}
        className={styles.radio}
        aria-label={`Episodio ${number}${state === "special" ? `, ${casillaNames.special}` : ""}`}
        checked={isStart}
        disabled={disabled}
        onChange={onPick}
      />
      <span aria-hidden="true">{episodioLabel(number)}</span>
    </label>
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

function CasillaText({ number, state, isStart, alsoIn }: CasillaProps & { alsoIn?: string }) {
  return (
    <>
      <span className="visually-hidden">
        Episodio {number}, {casillaNames[state]}
        {isStart && ", Episodio de inicio"}
        {alsoIn && `, también en ${alsoIn}`}
      </span>
      <span aria-hidden="true">{episodioLabel(number)}</span>
    </>
  );
}

interface CasillaLegendProps {
  /** Los que hay a la vista. */
  states: ReadonlySet<CasillaState>;
  /** Explica también la barra del Episodio de inicio. */
  hasStart?: boolean;
  /** Los que aquí se llaman de otra forma. */
  names?: Partial<Record<CasillaState, string>>;
}

/** Qué significa cada aspecto. */
export function CasillaLegend({ states, hasStart = false, names }: CasillaLegendProps) {
  const shown = (Object.keys(legendNames) as CasillaState[]).filter((state) => states.has(state));
  if (shown.length === 0 && !hasStart) return null;
  return (
    <p className={styles.legend} aria-hidden="true">
      {hasStart && (
        <LegendItem className={`${styles.off} ${styles.start}`}>Episodio de inicio</LegendItem>
      )}
      {shown.map((state) => (
        <LegendItem key={state} className={styles[state]}>
          {names?.[state] ?? legendNames[state]}
        </LegendItem>
      ))}
    </p>
  );
}

function LegendItem({
  className,
  children,
}: {
  className: string | undefined;
  children: ReactNode;
}) {
  return (
    <span>
      <span className={`${styles.cell} ${styles.swatch} ${className}`} />
      {children}
    </span>
  );
}
