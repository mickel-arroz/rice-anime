import { useId } from "react";
import styles from "./ColorPicker.module.css";
import { ColorPopover } from "./ColorPopover.tsx";

export interface ColorOption<Value> {
  label: string;
  value: Value;
  /** Cómo se pinta su muestra, en CSS. */
  sample: string;
}

interface ColorPickerProps<Value> {
  label: string;
  options: ColorOption<Value>[];
  value: Value | string;
  /** El que enseña el selector libre mientras no se ha usado. */
  fallback: string;
  onChange: (value: Value | string) => void;
}

/** Varios colores preparados, y otro cualquiera. */
export function ColorPicker<Value extends string | null>(props: ColorPickerProps<Value>) {
  const { label, options, value, fallback, onChange } = props;
  const name = useId();
  const isOther = !options.some((one) => one.value === value);
  return (
    <div className={styles.picker} role="radiogroup" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      {options.map((one) => (
        <input
          key={one.label}
          type="radio"
          name={name}
          className={styles.sample}
          aria-label={one.label}
          title={one.label}
          checked={one.value === value}
          onChange={() => onChange(one.value)}
          style={{ background: one.sample }}
        />
      ))}
      <ColorPopover label="Otro color" color={value ?? fallback} onChange={onChange}>
        <span className={styles.other}>
          <span
            className={`${styles.sample} ${isOther ? styles.chosen : styles.any}`}
            style={isOther ? { background: value ?? fallback } : undefined}
          />
          Otro color
          {isOther && <span className="visually-hidden">elegido: {value}</span>}
        </span>
      </ColorPopover>
    </div>
  );
}
