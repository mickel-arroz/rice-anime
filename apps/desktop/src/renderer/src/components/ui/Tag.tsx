import styles from "./Tag.module.css";

interface TagProps {
  children: string;
  /** Sobre una imagen, con los mismos colores en los dos temas. */
  onImage?: boolean;
  /** Llama menos la atención: dice algo que tienen todos. */
  isQuiet?: boolean;
  isSmall?: boolean;
}

/** Una etiqueta con borde, que dice algo de un Anime. */
export function Tag({ children, onImage, isQuiet, isSmall }: TagProps) {
  const look = [
    styles.tag,
    onImage && styles.onImage,
    isQuiet && styles.quiet,
    isSmall && styles.small,
  ];
  return <span className={look.filter(Boolean).join(" ")}>{children}</span>;
}
