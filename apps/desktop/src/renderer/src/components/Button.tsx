import type { ComponentProps } from "react";
import styles from "./Button.module.css";

interface ButtonProps extends ComponentProps<"button"> {
  /**
   * `primary` es la acción principal de la pantalla; `secondary`, todas las demás. `outline` y
   * `quiet` son la acción sugerida y la de salida mientras se espera algo.
   */
  variant: "primary" | "secondary" | "outline" | "quiet";
}

export function Button({ variant, ...props }: ButtonProps) {
  return <button type="button" className={`${styles.button} ${styles[variant]}`} {...props} />;
}
