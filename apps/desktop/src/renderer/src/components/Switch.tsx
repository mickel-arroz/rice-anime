import { type RefObject, useEffect, useRef } from "react";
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

/** Un interruptor, que además dice cómo está. */
export function Switch({ labelledBy, isOn, isSaving, disabled, onToggle, ref }: SwitchProps) {
  const own = useRef<HTMLButtonElement>(null);
  const button = ref ?? own;

  // Mientras se guarda se desactiva y suelta el foco.
  useEffect(() => {
    if (!isSaving && document.activeElement === document.body) button.current?.focus();
  }, [isSaving, button]);

  return (
    <button
      ref={button}
      type="button"
      role="switch"
      className={styles.switch}
      aria-checked={isOn}
      aria-labelledby={labelledBy}
      disabled={disabled || isSaving}
      onClick={onToggle}
    >
      {isSaving ? "Guardando" : isOn ? "Activado" : "Desactivado"}
      <span className={styles.cells} aria-hidden="true" />
    </button>
  );
}
