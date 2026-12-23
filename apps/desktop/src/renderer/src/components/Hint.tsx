import type { ReactNode } from "react";
import styles from "./Hint.module.css";

/** Explicación breve junto a una acción. */
export function Hint({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className={styles.hint}>
      {children}
    </p>
  );
}
