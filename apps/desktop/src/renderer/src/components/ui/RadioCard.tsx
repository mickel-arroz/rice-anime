import type { ReactNode } from "react";
import styles from "./RadioCard.module.css";

interface RadioCardProps {
  /** El grupo de opciones. */
  name: string;
  label: string;
  isChecked: boolean;
  disabled?: boolean;
  onPick: () => void;
  children: ReactNode;
}

/** Una opción de un `radiogroup`, con lo que hace falta para distinguirla. Se pulsa entera. */
export function RadioCard(props: RadioCardProps) {
  const { name, label, isChecked, disabled = false, onPick, children } = props;
  return (
    <label className={`${styles.card} ${isChecked ? styles.checked : ""}`}>
      <input
        type="radio"
        name={name}
        aria-label={label}
        checked={isChecked}
        disabled={disabled}
        onChange={onPick}
      />
      {children}
    </label>
  );
}
