import styles from "./Tag.module.css";

/**
 * Su color. `accent`: algo que lo distingue de los demás. `airing` y `finished`: su Estado. `quiet`: algo que
 * tienen todos, y llama menos la atención. `alert`: un problema.
 */
export type TagTone = "accent" | "alert" | "airing" | "finished" | "quiet";

interface TagProps {
  children: string;
  tone?: TagTone | undefined;
  isSmall?: boolean;
}

/** Una etiqueta con borde y sin relleno, que dice algo de un Anime. */
export function Tag({ children, tone = "accent", isSmall }: TagProps) {
  const look = [styles.tag, styles[tone], isSmall && styles.small];
  return <span className={look.filter(Boolean).join(" ")}>{children}</span>;
}
