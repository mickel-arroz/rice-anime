import { useId } from "react";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./CarruselAnimeCard.module.css";
import { Tag } from "./Tag.tsx";

interface CarruselAnimeCardProps {
  /**
   * `poster`: la imagen a la izquierda, de arriba abajo, y sitio para un botón bajo el título. `portrait`: la
   * imagen arriba y el texto debajo.
   */
  layout: "poster" | "portrait";
  title: string;
  /** Con `null` se ve un hueco. Sin ella, no se le deja sitio. */
  imageUrl?: string | null | undefined;
  /** Una línea con letra pequeña, antes del título. */
  detail?: string | null;
  /** Qué es: una serie, una película… */
  tag?: string | null | undefined;
  /** El `id` de algo de fuera que también lo describe. */
  describedBy?: string | undefined;
  /** Sin él no se puede pulsar: es el que ya está abierto. */
  onOpen?: (() => void) | undefined;
}

/**
 * Un Anime en un `Carrusel`. Pulsarla lo abre. Para no oírlo todo en cada una, su nombre es solo el título, y lo
 * demás la describe.
 */
export function CarruselAnimeCard(props: CarruselAnimeCardProps) {
  const { layout, title, imageUrl, detail, tag, describedBy, onOpen } = props;
  const id = useId();
  const className = `${styles.card} ${styles[layout]}`;
  const content = (
    <>
      {imageUrl !== undefined && (
        <span className={styles.image}>
          <AnimeImage url={imageUrl} />
        </span>
      )}
      <span className={styles.text}>
        {detail && <small id={`${id}-detail`}>{detail}</small>}
        {/* Si no cabe se corta: entero queda al pasar el ratón, y en el Detalle. */}
        <span id={`${id}-title`} className={styles.title} title={title}>
          {title}
        </span>
        <span id={`${id}-tag`} className={styles.tag}>
          {tag && (
            <Tag tone="quiet" isSmall>
              {tag}
            </Tag>
          )}
        </span>
      </span>
    </>
  );
  if (!onOpen) {
    return (
      <div className={className} aria-current="true">
        {content}
      </div>
    );
  }
  const description = [detail && `${id}-detail`, describedBy, `${id}-tag`].filter(Boolean);
  return (
    <button
      type="button"
      className={className}
      aria-labelledby={`${id}-title`}
      aria-describedby={description.join(" ")}
      onClick={onOpen}
    >
      {content}
    </button>
  );
}
