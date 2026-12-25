import styles from "./Select.module.css";

interface SelectProps {
  label: string;
  /** Lo que se puede elegir, en su orden. */
  options: string[];
  /** La posición de la elegida. */
  selected: number;
  onSelect: (index: number) => void;
}

/** Un desplegable, con los colores de un panel oscuro. */
export function Select({ label, options, selected, onSelect }: SelectProps) {
  return (
    <select
      className={styles.select}
      aria-label={label}
      value={selected}
      onChange={(event) => onSelect(Number(event.target.value))}
    >
      {options.map((option, index) => (
        <option key={option} value={index}>
          {option}
        </option>
      ))}
    </select>
  );
}
