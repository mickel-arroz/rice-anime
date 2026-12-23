import type { ReactNode } from "react";
import styles from "./Notice.module.css";

/** Aviso al Usuario; los lectores de pantalla lo anuncian al aparecer. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className={styles.notice}>
      {children}
    </p>
  );
}
