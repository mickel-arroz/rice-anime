import { Fragment, type Ref, useId } from "react";
import type { AnimeTag } from "./AnimeCard.tsx";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./ListAnimeCard.module.css";
import { Skeleton } from "./Skeleton.tsx";
import { Tag } from "./Tag.tsx";

interface ListAnimeCardProps {
  title: string;
  /** Con `null` se ve un hueco. */
  imageUrl: string | null;
  /** Qué es: una serie, una película… Sin él, no se sabe. */
  kind?: string | undefined;
  /** Lo que lo distingue de los demás. */
  tags: AnimeTag[];
  onOpen: () => void;
  ref?: Ref<HTMLButtonElement> | undefined;
}

/**
 * Un Anime entre otros de nombre parecido: la portada pequeña y el título entero al lado. Pulsarla lo abre. Su
 * nombre es el título con sus etiquetas, y lo que es la describe.
 */
export function ListAnimeCard({ title, imageUrl, kind, tags, onOpen, ref }: ListAnimeCardProps) {
  const id = useId();
  return (
    <button
      ref={ref}
      type="button"
      className={styles.card}
      aria-labelledby={tags.length > 0 ? `${id}-title ${id}-tags` : `${id}-title`}
      aria-describedby={kind && `${id}-kind`}
      onClick={onOpen}
    >
      <span className={styles.image}>
        <AnimeImage url={imageUrl} />
      </span>
      <span className={styles.text}>
        <span id={`${id}-title`} className={styles.title}>
          {title}
        </span>
        {kind && <small id={`${id}-kind`}> {kind}</small>}
        {tags.length > 0 && (
          <span id={`${id}-tags`} className={styles.tags}>
            {tags.map(({ text, tone }) => (
              <Fragment key={text}>
                {" "}
                <Tag tone={tone}>{text}</Tag>
              </Fragment>
            ))}
          </span>
        )}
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
      <Skeleton width={56} height={14} />
    </span>
  </div>
);
