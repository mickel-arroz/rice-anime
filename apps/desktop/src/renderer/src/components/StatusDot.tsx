import styles from "./StatusDot.module.css";

/** Un punto relleno, o hueco si no. Es un dibujo: el texto de al lado dice lo mismo. */
export function StatusDot({ on }: { on: boolean }) {
  return <span className={on ? styles.on : styles.off} aria-hidden="true" />;
}
