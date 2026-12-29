import type { ReactNode } from "react";
import type { AnimeVisto } from "../../../shared/sitios.ts";
import styles from "./AnimeHeader.module.css";
import { AnimeImage } from "./ui/AnimeImage.tsx";
import { Skeleton, SkeletonText } from "./ui/Skeleton.tsx";
import { Tag } from "./ui/Tag.tsx";
import type { AnimeTag } from "./ui/Tags.tsx";

interface AnimeHeaderProps extends Pick<AnimeVisto, "title" | "imageUrl" | "description"> {
  /** Se está leyendo: su descripción puede cambiar, y hasta saberlo sale su hueco. */
  isUpdating?: boolean;
  /** Su Estado, su Tipo y dónde está. */
  tags?: AnimeTag[];
  /** `null` mientras se leen. */
  generos?: string[] | null;
  /** Si lo vio, o el botón para marcarlo. */
  visto?: ReactNode;
}

/** La portada y el título de un Anime, arriba de su panel. La descripción larga sigue debajo de la portada. */
export function AnimeHeader(props: AnimeHeaderProps) {
  const { title, imageUrl, description, isUpdating = false } = props;
  const { tags = [], generos = [], visto } = props;
  return (
    <div className={styles.head}>
      <span className={styles.cover}>
        <AnimeImage url={imageUrl} />
      </span>
      <h2 className="plain-title">{title}</h2>
      {generos === null && tags.length === 0 ? (
        <TagsLoading widths={deTags} />
      ) : (
        <TagRow label="Sobre este Anime" tags={tags} />
      )}
      {generos === null ? (
        <TagsLoading widths={deGeneros} />
      ) : (
        <TagRow label="Géneros" tags={generos.map((text) => ({ text, tone: "quiet" }))} />
      )}
      {visto}
      {isUpdating ? (
        <DescriptionLoading saved={description} />
      ) : (
        description && <p>{description}</p>
      )}
    </div>
  );
}

/** Una línea de etiquetas. Sin ninguna, no ocupa sitio. */
const TagRow = ({ label, tags }: { label: string; tags: AnimeTag[] }) =>
  tags.length > 0 && (
    <ul className={styles.tags} aria-label={label}>
      {tags.map(({ text, tone }) => (
        <li key={text}>
          <Tag tone={tone}>{text}</Tag>
        </li>
      ))}
    </ul>
  );

/** Lo que miden las de cada línea mientras se leen. */
const deTags = [80, 52];
const deGeneros = [62, 78, 70];
const TagsLoading = ({ widths }: { widths: number[] }) => (
  <div className={styles.tags}>
    {widths.map((width) => (
      <Skeleton key={width} width={width} height={22} />
    ))}
  </div>
);

/** Lo que ocupa una descripción corriente. */
const deDescripcion = "Lo que ocupa una descripción. ".repeat(14).trim();
/** El hueco de la descripción, con la forma de la guardada: si no cambió, al salir nada se mueve. */
const DescriptionLoading = ({ saved }: { saved: string | null }) => (
  <p aria-hidden="true">
    <SkeletonText>{saved || deDescripcion}</SkeletonText>
  </p>
);

/** El hueco de la cabecera entera, mientras no se sabe nada del Anime. */
export const AnimeHeaderLoading = () => (
  <div className={styles.head}>
    <span className={styles.cover}>
      <Skeleton height="100%" borderRadius={0} />
    </span>
    <div className={styles.lines}>
      <Skeleton width="70%" height={26} />
      <TagsLoading widths={deTags} />
      <TagsLoading widths={deGeneros} />
    </div>
    <DescriptionLoading saved={null} />
  </div>
);

/** La pregunta sobre las casillas al elegir el Episodio de inicio. */
export const StartQuestion = ({ children }: { children: ReactNode }) => (
  <p className={styles.question}>{children}</p>
);
