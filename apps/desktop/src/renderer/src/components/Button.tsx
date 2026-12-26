import type { ComponentProps } from "react";
import styles from "./Button.module.css";

interface ButtonProps extends ComponentProps<"button"> {
  /**
   * `primary` es la acción principal de la pantalla; `secondary`, todas las demás. `outline` y
   * `quiet` son la acción sugerida y la de salida mientras se espera algo.
   */
  variant: "primary" | "secondary" | "outline" | "quiet";
}

/**
 * Desactivado no hace nada, pero conserva el foco. Uno de tipo `submit` sí envía su formulario, que
 * tiene que comprobarlo.
 */
export function Button({ variant, disabled, onClick, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`${styles.button} ${styles[variant]}`}
      {...props}
      aria-disabled={disabled}
      onClick={disabled ? undefined : onClick}
    />
  );
}
