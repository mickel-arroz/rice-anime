import { flor } from "../../../shared/flor.ts";
import styles from "./Marca.module.css";

/** Ajustada a la flor, sin el aire que deja su caja: así queda en línea con lo de al lado. */
const box = "6.4 7.2 51.2 51.2";

/** La flor de la app, sin el fondo que lleva su icono. Quien la pone dice el nombre. */
export const Marca = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox={box} aria-hidden="true">
    <path className={styles.petals} d={flor.petals} />
    <path className={styles.folds} d={flor.folds} />
    <path className={styles.grains} d={flor.grains} />
  </svg>
);
