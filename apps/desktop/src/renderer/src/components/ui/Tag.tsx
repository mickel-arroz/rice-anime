import styles from "./Tag.module.css";

/**
 * Su color. `accent`: algo que lo distingue de los demás. `airing` y `finished`: su Estado. `quiet`: algo que
 * tienen todos, y llama menos la atención.
 */
export type TagTone = "accent" | "airing" | "finished" | "quiet";

interface TagProps {
  children: string;
  /** Sobre una imagen, con los mismos colores en los dos temas. */
  onImage?: boolean;
  tone?: TagTone | undefined;
  isSmall?: boolean;
}

/** Una etiqueta con borde y sin relleno, que dice algo de un Anime. */
export function Tag({ children, onImage, tone = "accent", isSmall }: TagProps) {
  const look = [styles.tag, styles[tone], onImage && styles.onImage, isSmall && styles.small];
  return <span className={look.filter(Boolean).join(" ")}>{children}</span>;
}
