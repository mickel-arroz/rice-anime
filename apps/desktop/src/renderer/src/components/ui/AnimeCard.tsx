import { Fragment, type ReactNode } from "react";
import styles from "./AnimeCard.module.css";
import { AnimeImage } from "./AnimeImage.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { Tag, type TagTone } from "./Tag.tsx";

/**
 * `framed`: la portada entera a la izquierda, con su margen, y sitio para más datos. `cover`: la imagen la
 * llena, con el título encima. `compact`: baja, para una columna estrecha.
 */
type AnimeCardLayout = "framed" | "cover" | "compact";

/** Algo que se dice de él en pocas letras. */
export interface AnimeTag {
  text: string;
  tone?: TagTone;
}

interface AnimeCardProps {
  layout: AnimeCardLayout;
  title: string;
  /** Con `null` se ve un hueco. */
  imageUrl: string | null;
  /** Bajo el título. */
  tags?: AnimeTag[];
  /** Una línea con letra pequeña, bajo el título. */
  detail?: ReactNode;
  /** Lo demás, tras el título: debajo o, en `compact`, a su derecha. */
  children?: ReactNode;
  onOpen: () => void;
}

/** Un Anime en una lista. Pulsarla lo abre: por dentro solo puede llevar texto y dibujos. */
export function AnimeCard(props: AnimeCardProps) {
  const { layout, title, imageUrl, tags = [], detail, children, onOpen } = props;
  return (
    <button type="button" className={`${styles.card} ${styles[layout]}`} onClick={onOpen}>
      <span className={styles.image}>
        <AnimeImage url={imageUrl} />
      </span>
      <span className={styles.text}>
        {/* Si no cabe se corta: entero queda al pasar el ratón, y en el Detalle. */}
        <span className={styles.title} title={title}>
          {title}
        </span>
        {tags.length > 0 && (
          <span className={styles.tags}>
            {tags.map(({ text, tone }) => (
              <Fragment key={text}>
                {" "}
                <Tag tone={tone}>{text}</Tag>
              </Fragment>
            ))}
          </span>
        )}
        {detail && <small> {detail}</small>}
        {children}
      </span>
    </button>
  );
}

/** El hueco de una mientras carga. */
export function AnimeCardSkeleton({ layout }: { layout: AnimeCardLayout }) {
  switch (layout) {
    case "framed":
      return (
        <div className={`${styles.card} ${styles.framed}`}>
          <Skeleton width={100} height={150} borderRadius={8} />
          <span className={styles.text}>
            <Skeleton width="55%" height={22} />
            <Skeleton width={150} height={20} />
            <Skeleton width="35%" height={13} />
            <span className={styles.atEnd}>
              <Skeleton height={34} />
            </span>
          </span>
        </div>
      );
    case "cover":
      return <Skeleton height={240} borderRadius={8} />;
    case "compact":
      return (
        <div className={`${styles.card} ${styles.compact}`}>
          <Skeleton width={72} height={44} />
          <Skeleton width={130} height={14} />
        </div>
      );
  }
}
