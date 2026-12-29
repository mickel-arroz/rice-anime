import type { Visto } from "@rice-anime/shared";
import { type Ref, useId } from "react";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./ListAnimeCard.module.css";
import { Skeleton } from "./Skeleton.tsx";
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
  /** Si el Usuario ya lo vio. */
  visto?: Visto | undefined;
  onOpen: () => void;
  ref?: Ref<HTMLButtonElement> | undefined;
}

/**
 * Un Anime entre otros de nombre parecido: la portada pequeña y, al lado, su título y de qué trata. Pulsarla lo
 * abre. Todas miden lo mismo: lo que no cabe se corta con "…", y el título se lee entero al pasar el ratón. Su
 * nombre es el título con sus etiquetas y la marca de Visto, y la describen lo que es y de qué trata.
 */
export function ListAnimeCard(props: ListAnimeCardProps) {
  const { title, imageUrl, kind, description, tags, visto, onOpen, ref } = props;
  const id = useId();
  const describedBy = [kind && `${id}-kind`, description && `${id}-description`].filter(Boolean);
  return (
    <button
      ref={ref}
      type="button"
      className={styles.card}
      aria-labelledby={tags.length > 0 || visto ? `${id}-title ${id}-tags` : `${id}-title`}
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
          {kind && <small id={`${id}-kind`}> {kind}</small>}
          {description && (
            <span className={styles.rest}>
              {" "}
              <span id={`${id}-description`} className={styles.description}>
                {description}
              </span>
            </span>
          )}
        </span>
        <Tags id={`${id}-tags`} tags={tags} visto={visto} />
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
