import type { ComponentProps } from "react";
import styles from "./Card.module.css";

/** Tarjeta de la columna lateral. Necesita un nombre accesible: `aria-label` o `aria-labelledby`. */
export function Card(props: Omit<ComponentProps<"section">, "className">) {
  return <section className={styles.card} {...props} />;
}
