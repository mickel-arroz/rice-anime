import { type CSSProperties, type ReactNode, useId } from "react";
import {
  type CasillaState,
  casillaNames,
  type Familia,
  familiaNames,
  familiaOf,
  familiasIn,
} from "../casillas.ts";
import { episodioLabel } from "../episodios.ts";
import styles from "./Casilla.module.css";

/** El icono de cada familia: se distinguen también sin el color. */
const icons: Record<Familia, string> = {
  downloaded: "M4 12.5l5.5 5.5L20 6.5",
  onTheWay: "M12 4v15M5.5 12.5L12 19l6.5-6.5",
  attention: "M12 4v10M12 19.5v.01",
  off: "M5 12h14",
};
const flagIcon = "M6 21V4M6 4h12l-3 4.5L18 13H6";

interface CasillaProps {
  number: number;
  state: CasillaState;
  /** Es el Episodio de inicio: una bandera en la esquina, que se suma a cualquier estado. */
  isStart?: boolean;
  /** Es el Episodio de inicio que tiene, mientras elige otro: la bandera, a trazos. */
  wasStart?: boolean;
  /** Cuánto lleva la que baja, de 0 a 100: una línea en su base. Si no se sabe, la casilla pulsa. */
  percent?: number | null;
  /** En una fila que recorta lo que sobra: más baja, y con la bandera dentro. */
  isCompact?: boolean;
  /** Para darle un tamaño donde no lo pone una cuadrícula. */
  className?: string | undefined;
}

/** La casilla de un Episodio. El color y el icono dicen su familia; el estado exacto se oye, o se lee al pulsarla. */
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
  /** Lo que se oye tras su número. */
  description: string;
  disabled: boolean;
  onPick: () => void;
}

/** La misma, como opción de un grupo: la elegida es el Episodio de inicio. */
export function CasillaOption(options: CasillaOptionProps) {
  const { name, description, disabled, onPick, ...props } = options;
  const about = useId();
  const { number, state, isStart = false } = props;
  return (
    <label {...casillaLook(props)}>
      {/* biome-ignore lint/correctness/noRestrictedElements: no se ve, solo la casilla que lo rodea. */}
      <input
        type="radio"
        name={name}
        className={styles.radio}
        aria-label={`Episodio ${number}${state === "special" ? `, ${casillaNames.special}` : ""}`}
        aria-describedby={about}
        checked={isStart}
        disabled={disabled}
        onChange={onPick}
      />
      <span id={about} className="visually-hidden">
        {description}
      </span>
      <CasillaDrawing {...props} />
    </label>
  );
}

interface CasillaCheckboxProps extends CasillaProps {
  isChecked: boolean;
  /** Es la que recibe el foco con el tabulador. */
  isTabStop: boolean;
  /** No se puede marcar, pero sí leer qué es de él. */
  disabled: boolean;
  onFocus: () => void;
  /** `isExtending`: con Mayús, para marcar varios seguidos. */
  onPress: (isExtending: boolean) => void;
}

/** La misma, para elegir varios: en lugar del icono de su familia lleva el cuadrito que se marca. */
export function CasillaCheckbox(options: CasillaCheckboxProps) {
  const { isChecked, isTabStop, disabled, onFocus, onPress, ...props } = options;
  const look = casillaLook(props);
  return (
    // biome-ignore lint/correctness/noRestrictedElements: su aspecto es el de la casilla, no el de un botón.
    // biome-ignore lint/a11y/useSemanticElements: la que no se puede marcar también recibe el foco, para leerla.
    <button
      type="button"
      role="checkbox"
      {...look}
      className={`${look.className} ${disabled ? styles.unavailable : styles.check}`}
      aria-checked={isChecked}
      aria-disabled={disabled}
      tabIndex={isTabStop ? 0 : -1}
      data-episodio={props.number}
      onFocus={onFocus}
      onClick={(event) => onPress(event.shiftKey)}
    >
      <CasillaText {...props} hasBox={!disabled} />
    </button>
  );
}

function casillaLook(props: CasillaProps) {
  const { number, state, isStart, percent = null, isCompact, className } = props;
  const classes = [
    styles.cell,
    styles[familiaOf(state)],
    state === "downloading" && styles.downloading,
    state === "downloading" && percent === null && styles.working,
    state === "upcoming" && styles.upcoming,
    // "1100.5" no cabe con el tamaño de las demás.
    episodioLabel(number).length > 5 && styles.long,
    isCompact && styles.compact,
    isStart && styles.start,
    className,
  ];
  return {
    className: classes.filter(Boolean).join(" "),
    ...(state === "downloading" && {
      style: { "--percent": `${percent ?? 0}%` } as CSSProperties,
    }),
  };
}

function CasillaText(props: CasillaProps & { alsoIn?: string; hasBox?: boolean }) {
  const { number, state, isStart, wasStart, alsoIn } = props;
  return (
    <>
      <span className="visually-hidden">
        Episodio {number}, {casillaNames[state]}
        {isStart && ", Episodio de inicio"}
        {wasStart && ", tu inicio actual"}
        {alsoIn && `, también en ${alsoIn}`}
      </span>
      <CasillaDrawing {...props} />
    </>
  );
}

/** Lo que se ve dentro: el número, el icono de su familia, o el cuadrito que se marca, y la bandera. */
function CasillaDrawing(props: CasillaProps & { hasBox?: boolean }) {
  const { number, state, isStart, wasStart, hasBox = false } = props;
  return (
    <>
      <span aria-hidden="true">{episodioLabel(number)}</span>
      {hasBox ? (
        <span className={styles.box}>
          <Icon path={icons.downloaded} />
        </span>
      ) : (
        <Icon path={icons[familiaOf(state)]} />
      )}
      {(isStart || wasStart) && (
        <span className={`${styles.flag} ${isStart ? "" : styles.was}`}>
          <Icon path={flagIcon} />
        </span>
      )}
    </>
  );
}

function Icon({ path }: { path: string }) {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

interface CasillaLegendProps {
  /** Los que hay a la vista. */
  states: Iterable<CasillaState>;
  /** Explica también la bandera del Episodio de inicio. */
  hasStart?: boolean;
  /** Y la del que tiene, mientras elige otro. */
  hadStart?: boolean;
}

/** Qué significa cada familia de las que hay a la vista. */
export function CasillaLegend(props: CasillaLegendProps) {
  const { states, hasStart = false, hadStart = false } = props;
  const familias = familiasIn(states);
  if (familias.length === 0 && !hasStart) return null;
  return (
    <p className={styles.legend} aria-hidden="true">
      {hasStart && (
        <LegendItem className={styles.start} icon={flagIcon}>
          Episodio de inicio
        </LegendItem>
      )}
      {hadStart && (
        <LegendItem className={`${styles.start} ${styles.was}`} icon={flagIcon}>
          Tu inicio actual
        </LegendItem>
      )}
      {familias.map((familia) => (
        <LegendItem key={familia} className={styles[familia]} icon={icons[familia]}>
          {familiaNames[familia]}
        </LegendItem>
      ))}
    </p>
  );
}

interface LegendItemProps {
  className: string | undefined;
  icon: string;
  children: ReactNode;
}

function LegendItem({ className, icon, children }: LegendItemProps) {
  return (
    <span>
      <span className={`${styles.cell} ${styles.swatch} ${className}`}>
        <Icon path={icon} />
      </span>
      {children}
    </span>
  );
}
