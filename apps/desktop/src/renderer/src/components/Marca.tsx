import { flor, florViewBox } from "@rice-anime/shared";
import styles from "./Marca.module.css";

/** La flor de la app, sin el fondo que lleva su icono. Quien la pone dice el nombre. */
export const Marca = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox={florViewBox} aria-hidden="true">
    <path className={styles.petals} d={flor.petals} />
    <path className={styles.folds} d={flor.folds} />
    <path className={styles.grains} d={flor.grains} />
  </svg>
);
