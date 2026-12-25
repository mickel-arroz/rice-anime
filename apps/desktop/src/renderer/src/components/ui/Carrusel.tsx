import { type ReactNode, useId } from "react";
import styles from "./Carrusel.module.css";

interface CarruselProps {
  title: string;
  /** Un `<li>` por card, que toma sus medidas de aquí. */
  children: ReactNode;
}

/** Una fila de cards de borde a borde de la ventana, que se desplaza de lado si no caben. */
export function Carrusel({ title, children }: CarruselProps) {
  const titleId = useId();
  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h2 id={titleId}>{title}</h2>
      </header>
      <ul className={styles.row} aria-labelledby={titleId}>
        {children}
      </ul>
    </section>
  );
}
