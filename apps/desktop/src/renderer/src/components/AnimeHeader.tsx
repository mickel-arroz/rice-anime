import type { ReactNode } from "react";
import type { AnimeVisto } from "../../../shared/sitios.ts";
import styles from "./AnimeHeader.module.css";
import { AnimeImage } from "./ui/AnimeImage.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { Tag } from "./ui/Tag.tsx";

interface AnimeHeaderProps extends Pick<AnimeVisto, "title" | "imageUrl" | "description"> {
  tag?: string | null;
  /** `null` mientras se leen. */
  generos?: string[] | null;
  /** Si lo vio, o el botón para marcarlo. */
  visto?: ReactNode;
}

/** La portada y el título de un Anime, arriba de su panel. La descripción larga sigue debajo de la portada. */
export function AnimeHeader(props: AnimeHeaderProps) {
  const { title, imageUrl, description, tag, generos = [], visto } = props;
  return (
    <div className={styles.head}>
      <span className={styles.cover}>
        <AnimeImage url={imageUrl} />
      </span>
      <h2 className="plain-title">{title}</h2>
      {(tag || generos === null || generos.length > 0) && (
        <div className={styles.tags}>
          {tag && <Tag>{tag}</Tag>}
          {generos === null ? <GenerosLoading /> : <Generos generos={generos} />}
        </div>
      )}
      {visto}
      {description && <p>{description}</p>}
    </div>
  );
}

const Generos = ({ generos }: { generos: string[] }) =>
  generos.length > 0 && (
    <ul aria-label="Géneros">
      {generos.map((genero) => (
        <li key={genero}>
          <Tag tone="quiet">{genero}</Tag>
        </li>
      ))}
    </ul>
  );

const GenerosLoading = () =>
  [62, 78, 70].map((width) => <Skeleton key={width} {...{ width }} height={22} />);

/** El hueco de la cabecera entera, mientras no se sabe nada del Anime. */
export const AnimeHeaderLoading = () => (
  <div className={styles.head}>
    <span className={styles.cover}>
      <Skeleton height="100%" borderRadius={0} />
    </span>
    <div className={styles.lines}>
      <Skeleton width="70%" height={26} />
      <div className={styles.tags}>
        <GenerosLoading />
      </div>
      <Skeleton height={14} />
      <Skeleton width="90%" height={14} />
    </div>
  </div>
);

/** La pregunta sobre las casillas al elegir el Episodio de inicio. */
export const StartQuestion = ({ children }: { children: ReactNode }) => (
  <p className={styles.question}>{children}</p>
);
