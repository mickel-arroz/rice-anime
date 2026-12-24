import type { RefObject } from "react";
import styles from "./Switch.module.css";

interface SwitchProps {
  /** El id del texto que lo nombra. */
  labelledBy: string;
  isOn: boolean;
  isSaving: boolean;
  disabled?: boolean;
  onToggle: () => void;
  ref?: RefObject<HTMLButtonElement | null>;
}

/** Un interruptor, que además dice cómo está. Desactivado conserva el foco, como `Button`. */
export function Switch({ labelledBy, isOn, isSaving, disabled, onToggle, ref }: SwitchProps) {
  const isDisabled = disabled || isSaving;
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      className={styles.switch}
      aria-checked={isOn}
      aria-labelledby={labelledBy}
      aria-disabled={isDisabled}
      onClick={isDisabled ? undefined : onToggle}
    >
      {isSaving ? "Guardando" : isOn ? "Activado" : "Desactivado"}
      <span className={styles.cells} aria-hidden="true" />
    </button>
  );
}
