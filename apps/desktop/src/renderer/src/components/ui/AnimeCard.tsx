import { Fragment, type ReactNode, useId } from "react";
import styles from "./AnimeCard.module.css";
import { AnimeImage } from "./AnimeImage.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { Tag } from "./Tag.tsx";

/**
 * `row`: a lo ancho, con sitio para más datos. `cover`: la imagen la llena, con el título encima.
 * `compact`: baja, para una columna estrecha. `poster`: llena su hueco, con la imagen de arriba abajo y sitio
 * para un botón bajo el título. `portrait`: la imagen arriba y el texto debajo, con `detail` antes del título.
 */
type AnimeCardLayout = "row" | "cover" | "compact" | "poster" | "portrait";
/** En una fila de muchas, el nombre de cada una es solo el título, y lo demás se lee después. */
const inRowOfMany: AnimeCardLayout[] = ["poster", "portrait"];

/** Algo que se dice de él en pocas letras. */
export interface AnimeTag {
  text: string;
  /** Llama menos la atención. */
  isQuiet?: boolean;
}

interface AnimeCardProps {
  layout: AnimeCardLayout;
  title: string;
  /** Con `null` se ve un hueco. Sin ella, no se le deja sitio. */
  imageUrl?: string | null | undefined;
  /** En `poster`, en la esquina de abajo; en las demás, bajo el título. */
  tags?: AnimeTag[];
  /** Una línea con letra pequeña, bajo el título. */
  detail?: ReactNode;
  /** El `id` de algo de fuera que también lo describe. */
  describedBy?: string | undefined;
  /** Lo demás, tras el título: debajo o, en `compact`, a su derecha. */
  children?: ReactNode;
  /** Sin él no se puede pulsar: es el que ya está abierto. */
  onOpen?: (() => void) | undefined;
}

/** Un Anime en una lista. Pulsarla lo abre: por dentro solo puede llevar texto y dibujos. */
export function AnimeCard(props: AnimeCardProps) {
  const { layout, title, imageUrl, tags = [], detail, describedBy, children, onOpen } = props;
  const id = useId();
  const description = [
    detail && `${id}-detail`,
    describedBy,
    tags.length > 0 && `${id}-tags`,
  ].filter(Boolean);
  const label = inRowOfMany.includes(layout) && {
    "aria-labelledby": `${id}-title`,
    ...(description.length > 0 && { "aria-describedby": description.join(" ") }),
  };
  const line = detail && <small id={`${id}-detail`}> {detail}</small>;
  const isLineFirst = layout === "portrait";
  const className = `${styles.card} ${styles[layout]}`;
  const content = (
    <>
      {imageUrl !== undefined && (
        <span className={styles.image}>
          <AnimeImage url={imageUrl} />
        </span>
      )}
      <span className={styles.text}>
        {isLineFirst && line}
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
        {!isLineFirst && line}
        {children}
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
  return (
    <button type="button" className={className} onClick={onOpen} {...label}>
      {content}
    </button>
  );
}

/** El hueco de una mientras carga. */
export function AnimeCardSkeleton({
  layout,
}: {
  layout: Exclude<AnimeCardLayout, "poster" | "portrait">;
}) {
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
