import { type ReactNode, type Ref, useId } from "react";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./ListAnimeCard.module.css";
import { Skeleton } from "./Skeleton.tsx";
import { Tag } from "./Tag.tsx";
import { type AnimeTag, Tags } from "./Tags.tsx";

interface ListAnimeCardProps {
  title: string;
  /** Con `null` se ve un hueco. */
  imageUrl: string | null;
  /** Qué es: una serie, una película… Sin él, no se sabe. */
  kind?: string | undefined;
  /** De qué trata. Se ven las líneas que quepan. */
  description?: string | undefined;
  /** Lo que lo distingue de los demás. */
  tags: AnimeTag[];
  /** Algo más que se dice de él sin ser una etiqueta, tras ellas. Solo texto y dibujos. */
  mark?: ReactNode;
  onOpen: () => void;
  ref?: Ref<HTMLButtonElement> | undefined;
}

/**
 * Un Anime entre otros de nombre parecido: la portada pequeña y, al lado, su título y de qué trata. Pulsarla lo
 * abre. Todas miden lo mismo: lo que no cabe se corta con "…", y el título se lee entero al pasar el ratón. Su
 * nombre es el título con sus etiquetas y su marca, y la describen lo que es y de qué trata.
 */
export function ListAnimeCard(props: ListAnimeCardProps) {
  const { title, imageUrl, kind, description, tags, mark, onOpen, ref } = props;
  const id = useId();
  const describedBy = [kind && `${id}-kind`, description && `${id}-description`].filter(Boolean);
  return (
    <button
      ref={ref}
      type="button"
      className={styles.card}
      aria-labelledby={tags.length > 0 || mark ? `${id}-title ${id}-tags` : `${id}-title`}
      aria-describedby={describedBy.join(" ") || undefined}
      onClick={onOpen}
    >
      <span className={styles.image}>
        <AnimeImage url={imageUrl} />
      </span>
      <span className={styles.text}>
        <span className={`${styles.main} ${description ? styles.described : ""}`}>
          <span id={`${id}-title`} className={styles.title} title={title}>
            {title}
          </span>
          {kind && (
            <span id={`${id}-kind`} className={styles.kind}>
              {" "}
              <Tag tone="quiet">{kind}</Tag>
            </span>
          )}
          {description && (
            <span className={styles.rest}>
              {" "}
              <span id={`${id}-description`} className={styles.description}>
                {description}
              </span>
            </span>
          )}
        </span>
        <Tags id={`${id}-tags`} tags={tags} mark={mark} />
      </span>
    </button>
  );
}

/** El hueco de una mientras carga. */
export const ListAnimeCardSkeleton = () => (
  <div className={styles.card}>
    <Skeleton width={88} height={132} borderRadius={6} />
    <span className={styles.text}>
      <Skeleton width="70%" height={20} />
      <Skeleton width={56} height={22} />
    </span>
  </div>
);
