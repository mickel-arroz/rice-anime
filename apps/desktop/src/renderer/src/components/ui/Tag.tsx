import styles from "./Tag.module.css";

interface TagProps {
  children: string;
  /** Sobre una imagen, con los mismos colores en los dos temas. */
  onImage?: boolean;
}

/** Una etiqueta con borde, que dice algo especial de un Anime. */
export function Tag({ children, onImage = false }: TagProps) {
  return <span className={`${styles.tag} ${onImage ? styles.onImage : ""}`}>{children}</span>;
}
