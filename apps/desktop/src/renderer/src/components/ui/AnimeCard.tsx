import { Fragment, type ReactNode, useId } from "react";
import styles from "./AnimeCard.module.css";
import { AnimeImage } from "./AnimeImage.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { Tag } from "./Tag.tsx";

/**
 * `row`: a lo ancho, con sitio para más datos. `cover`: la imagen la llena, con el título encima.
 * `compact`: baja, para una columna estrecha. `poster`: llena su hueco, con la imagen de arriba abajo y sitio
 * para un botón bajo el título.
 */
type AnimeCardLayout = "row" | "cover" | "compact" | "poster";

/** Algo que se dice de él en pocas letras. */
export interface AnimeTag {
  text: string;
  /** Llama menos la atención. */
  isQuiet?: boolean;
}

interface AnimeCardProps {
  layout: AnimeCardLayout;
  title: string;
  imageUrl: string | null;
  /** En `row`, bajo el título; en `poster`, en la esquina de abajo. */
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
  const id = useId();
  // En una fila de muchas su nombre es solo el título, y las etiquetas se leen después.
  const label = layout === "poster" && {
    "aria-labelledby": `${id}-title`,
    ...(tags.length > 0 && { "aria-describedby": `${id}-tags` }),
  };
  return (
    <button
      type="button"
      className={`${styles.card} ${styles[layout]}`}
      onClick={onOpen}
      {...label}
    >
      <span className={styles.image}>
        <AnimeImage url={imageUrl} />
      </span>
      <span className={styles.text}>
        {/* Si no cabe se corta: entero queda al pasar el ratón, y en el Detalle. */}
        <span id={`${id}-title`} className={styles.title} title={title}>
          {title}
        </span>
        {tags.length > 0 && (
          <span id={`${id}-tags`} className={styles.tags}>
            {tags.map(({ text, isQuiet = false }) => (
              <Fragment key={text}>
                {" "}
                <Tag isQuiet={isQuiet}>{text}</Tag>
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
export function AnimeCardSkeleton({ layout }: { layout: Exclude<AnimeCardLayout, "poster"> }) {
  switch (layout) {
    case "row":
      return (
        <div className={`${styles.card} ${styles.row}`}>
          <Skeleton width={76} height={104} />
          <span className={styles.text}>
            <Skeleton width="55%" height={18} />
            <Skeleton width={150} height={20} />
            <Skeleton width="35%" height={13} />
            <Skeleton height={34} />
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
