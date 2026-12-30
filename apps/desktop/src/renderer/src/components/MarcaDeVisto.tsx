import type { VistoEnIndice } from "@rice-anime/shared";
import { Estrellas } from "./Estrellas.tsx";
import styles from "./MarcaDeVisto.module.css";
import { Icon } from "./ui/Icon.tsx";

interface MarcaDeVistoProps extends Pick<VistoEnIndice, "calificacion"> {
  /** Para una card estrecha. */
  isSmall?: boolean;
}

/** Dice en una card que el Usuario ya vio el Anime, y su Calificación. No se pulsa: eso se hace en su Detalle. */
export const MarcaDeVisto = ({ calificacion, isSmall = false }: MarcaDeVistoProps) => (
  <span className={styles.marca}>
    <Icon name="check" size={14} strokeWidth={2.5} />
    Visto <Estrellas calificacion={calificacion} size={isSmall ? 12 : 14} />
  </span>
);
