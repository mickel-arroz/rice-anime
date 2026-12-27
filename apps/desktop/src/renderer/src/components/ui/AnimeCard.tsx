import { Fragment, type ReactNode, useId } from "react";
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
  /** Las líneas que puede ocupar en `framed`. */
  titleLines?: 1 | 2;
  /**
   * Para no oírlo todo en cada una, su nombre es solo el título, y las etiquetas y el detalle la describen. Sin
   * ella, su nombre es todo su texto.
   */
  isNamedByTitle?: boolean;
  /** Con `null` se ve un hueco. */
  imageUrl: string | null;
  /** Bajo el título. */
  tags?: AnimeTag[];
  /** Con letra pequeña, bajo el título. Si es lo último de una `framed`, va al final de la card. */
  detail?: ReactNode;
  /** Lo demás, tras el título: debajo o, en `compact`, a su derecha. */
  children?: ReactNode;
  /** Se acaba de quitar: difuminada en su sitio, y no hace nada. */
  isFaded?: boolean;
  onOpen: () => void;
}

/** Un Anime en una lista. Pulsarla lo abre: por dentro solo puede llevar texto y dibujos. */
export function AnimeCard(props: AnimeCardProps) {
  const { layout, title, titleLines = 1, isNamedByTitle, imageUrl, tags = [], detail } = props;
  const { children, isFaded, onOpen } = props;
  const id = useId();
  const [titleId, tagsId, detailId] = [`${id}-title`, `${id}-tags`, `${id}-detail`];
  return (
    <button
      type="button"
      className={`${styles.card} ${styles[layout]}`}
      {...(isNamedByTitle && {
        "aria-labelledby": titleId,
        "aria-describedby": `${tagsId} ${detailId}`,
      })}
      inert={isFaded}
      onClick={onOpen}
    >
      <span className={styles.image}>
        <AnimeImage url={imageUrl} />
      </span>
      <span className={styles.text}>
        {/* Si no cabe se corta: entero queda al pasar el ratón, y en el Detalle. */}
        <span
          id={titleId}
          className={`${styles.title} ${titleLines === 2 ? styles.twoLines : ""}`}
          title={title}
        >
          {title}
        </span>
        {tags.length > 0 && (
          <span id={tagsId} className={styles.tags}>
            {tags.map(({ text, tone }) => (
              <Fragment key={text}>
                {" "}
                <Tag tone={tone}>{text}</Tag>
              </Fragment>
            ))}
          </span>
        )}
        {detail && (
          <small id={detailId} className={children ? undefined : styles.atEnd}>
            {" "}
            {detail}
          </small>
        )}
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
              <Skeleton height={44} />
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
