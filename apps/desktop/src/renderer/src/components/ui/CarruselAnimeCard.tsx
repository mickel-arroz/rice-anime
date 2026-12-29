import { type ReactNode, useId } from "react";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./CarruselAnimeCard.module.css";
import { Skeleton } from "./Skeleton.tsx";
import { Tag } from "./Tag.tsx";

interface CarruselAnimeCardProps {
  title: string;
  /** Con `null` se ve un hueco. Sin ella, no se le deja sitio. */
  imageUrl?: string | null | undefined;
  /** Una línea con letra pequeña, antes del título. */
  detail?: string | null;
  /** Qué es: una serie, una película… */
  tag?: string | null | undefined;
  /** Algo más que se dice de él, debajo. Solo texto y dibujos. */
  mark?: ReactNode;
  /** Lo último, al final de la card, en lugar de la etiqueta. */
  children?: ReactNode;
  /** El `id` de algo de fuera que también lo describe. */
  describedBy?: string | undefined;
  /** Sin él no se puede pulsar: es el que ya está abierto. */
  onOpen?: (() => void) | undefined;
}

/**
 * Un Anime en un `Carrusel`, con la imagen arriba y el texto debajo. Pulsarla lo abre. Para no oírlo todo en cada una, su nombre es solo el título, y lo
 * demás la describe.
 */
export function CarruselAnimeCard(props: CarruselAnimeCardProps) {
  const { title, imageUrl, detail, tag, mark, children, describedBy, onOpen } = props;
  const id = useId();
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
        <span id={`${id}-tag`} className={children ? styles.end : styles.tag}>
          {children ??
            (tag && (
              <Tag tone="quiet" isSmall>
                {tag}
              </Tag>
            ))}
        </span>
        {mark && (
          <span id={`${id}-mark`} className={styles.mark}>
            {mark}
          </span>
        )}
      </span>
    </>
  );
  if (!onOpen) {
    return (
      <div className={styles.card} aria-current="true">
        {content}
      </div>
    );
  }
  const description = [
    detail && `${id}-detail`,
    describedBy,
    `${id}-tag`,
    mark && `${id}-mark`,
  ].filter(Boolean);
  return (
    <button
      type="button"
      className={styles.card}
      aria-labelledby={`${id}-title`}
      aria-describedby={description.join(" ")}
      onClick={onOpen}
    >
      {content}
    </button>
  );
}

/** Su hueco mientras carga, con el título más largo que cabe: la fila mide lo que la más alta. */
export function CarruselAnimeCardSkeleton(props: { hasImage: boolean; hasDetail?: boolean }) {
  const { hasImage, hasDetail = true } = props;
  return (
    <div className={styles.card}>
      {hasImage && (
        <span className={styles.image}>
          <Skeleton height="100%" borderRadius={0} />
        </span>
      )}
      <span className={styles.text}>
        {hasDetail && (
          <small>
            <Skeleton width="55%" height="1.4em" />
          </small>
        )}
        <span className={styles.title}>
          <Skeleton height="4.2em" />
        </span>
        <span className={styles.tag}>
          <Skeleton width={48} height={20} />
        </span>
      </span>
    </div>
  );
}
