import type { Visto } from "@rice-anime/shared";
import { useId } from "react";
import { MarcaDeVisto } from "../MarcaDeVisto.tsx";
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
  /** Si el Usuario ya lo vio. */
  visto?: Visto | undefined;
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
  const { title, imageUrl, detail, tag, visto, describedBy, onOpen } = props;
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
        <span id={`${id}-tag`} className={styles.tag}>
          {tag && (
            <Tag tone="quiet" isSmall>
              {tag}
            </Tag>
          )}
        </span>
        {visto && (
          <span id={`${id}-visto`} className={styles.visto}>
            <MarcaDeVisto {...visto} isSmall />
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
    visto && `${id}-visto`,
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
export function CarruselAnimeCardSkeleton({ hasImage }: { hasImage: boolean }) {
  return (
    <div className={styles.card}>
      {hasImage && (
        <span className={styles.image}>
          <Skeleton height="100%" borderRadius={0} />
        </span>
      )}
      <span className={styles.text}>
        <small>
          <Skeleton width="55%" height="1.4em" />
        </small>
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
