import type { ComponentProps } from "react";
import styles from "./Input.module.css";

interface InputProps extends Omit<ComponentProps<"input">, "className"> {
  /** `field` es el de siempre; `editing`, el que ocupa el lugar de un texto mientras se cambia. */
  variant: "field" | "editing";
}

/** Un campo de texto. Necesita un nombre accesible: `aria-label` o una etiqueta. */
export function Input({ variant, ...props }: InputProps) {
  return <input className={`${styles.input} ${styles[variant]}`} {...props} />;
}
