import type { ReactNode } from "react";
import type { AnimeVisto } from "../../../shared/sitios.ts";
import styles from "./AnimeHeader.module.css";
import { AnimeImage } from "./ui/AnimeImage.tsx";
import { Tag } from "./ui/Tag.tsx";

interface AnimeHeaderProps extends Pick<AnimeVisto, "title" | "imageUrl" | "description"> {
  tag?: string | null;
}

/** La portada y el título de un Anime, arriba de su panel. */
export function AnimeHeader({ title, imageUrl, description, tag }: AnimeHeaderProps) {
  return (
    <div className={styles.head}>
      <span className={styles.cover}>
        <AnimeImage url={imageUrl} />
      </span>
      <div className={styles.headText}>
        <h2 className="plain-title">{title}</h2>
        {tag && <Tag>{tag}</Tag>}
        {description && <p>{description}</p>}
      </div>
    </div>
  );
}

/** La pregunta sobre las casillas al elegir el Episodio de inicio. */
export const StartQuestion = ({ children }: { children: ReactNode }) => (
  <p className={styles.question}>{children}</p>
);
