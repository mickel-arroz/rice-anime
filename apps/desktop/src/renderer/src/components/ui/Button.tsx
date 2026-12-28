import type { ComponentProps } from "react";
import styles from "./Button.module.css";

interface ButtonProps extends Omit<ComponentProps<"button">, "className"> {
  /**
   * `primary` es la acción principal de la pantalla; `secondary`, todas las demás. `outline` y
   * `quiet` son la acción sugerida y la de salida mientras se espera algo. `inherit` toma el color y
   * la letra de donde está. `icon` es cuadrado, para un dibujo solo. `link` va dentro de un texto.
   * `select` enseña lo elegido y abre una lista. `plain` no tiene aspecto propio: es lo que lleva
   * dentro, que se puede pulsar.
   */
  variant:
    | "primary"
    | "secondary"
    | "outline"
    | "quiet"
    | "inherit"
    | "icon"
    | "select"
    | "link"
    | "plain";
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
