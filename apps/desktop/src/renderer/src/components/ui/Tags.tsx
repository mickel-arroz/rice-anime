import { Fragment } from "react";
import { Tag, type TagTone } from "./Tag.tsx";
import styles from "./Tags.module.css";

/** Algo que se dice de un Anime en pocas letras. */
export interface AnimeTag {
  text: string;
  tone?: TagTone;
}

interface TagsProps {
  /** Para nombrar o describir la card con ellas. */
  id: string;
  tags: AnimeTag[];
  className?: string | undefined;
}

/** Las etiquetas de un Anime en su card. Sin ninguna, no ocupan sitio. */
export function Tags({ id, tags, className = "" }: TagsProps) {
  if (tags.length === 0) return null;
  return (
    <span id={id} className={`${styles.tags} ${className}`}>
      {tags.map(({ text, tone }) => (
        <Fragment key={text}>
          {" "}
          <Tag tone={tone}>{text}</Tag>
        </Fragment>
      ))}
    </span>
  );
}
