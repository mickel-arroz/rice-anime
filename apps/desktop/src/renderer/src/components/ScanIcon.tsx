import styles from "./ScanIcon.module.css";

/** "Validar": un visor con una marca. */
export function ScanIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className={styles.icon}>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8.5 12l2.5 2.5 4.5-5" />
    </svg>
  );
}
