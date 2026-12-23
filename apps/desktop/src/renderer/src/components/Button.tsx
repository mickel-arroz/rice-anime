import type { ComponentProps } from "react";
import styles from "./Button.module.css";

interface ButtonProps extends ComponentProps<"button"> {
  /** `primary` es la acción principal de la pantalla; `secondary`, todas las demás. */
  variant: "primary" | "secondary";
}

export function Button({ variant, ...props }: ButtonProps) {
  return <button type="button" className={`${styles.button} ${styles[variant]}`} {...props} />;
}
