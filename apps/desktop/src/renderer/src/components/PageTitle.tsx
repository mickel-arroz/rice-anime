import type { ReactNode } from "react";
import styles from "./PageTitle.module.css";

/** Título de lo que muestra la columna principal. */
export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className={styles.title}>{children}</h1>;
}
