import type { ReactNode } from "react";
import styles from "./BusyLabel.module.css";

interface BusyLabelProps {
  isBusy: boolean;
  /** Lo que dice mientras tanto. */
  busy: ReactNode;
  /** Lo más ancho que llega a decir, si cambia mientras tanto. */
  widest?: string;
  children: ReactNode;
}

/** El texto de un botón que dice cómo va lo que se le pidió. Todos ocupan el mismo sitio: así no cambia de ancho. */
export function BusyLabel({ isBusy, busy, widest, children }: BusyLabelProps) {
  return (
    <span className={styles.labels}>
      <span className={isBusy ? styles.hidden : undefined}>{children}</span>
      <span className={isBusy ? undefined : styles.hidden}>{busy}</span>
      {widest && (
        <span className={styles.hidden} aria-hidden="true">
          {widest}
        </span>
      )}
    </span>
  );
}
