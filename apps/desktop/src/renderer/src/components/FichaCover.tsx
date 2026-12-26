import styles from "./FichaCover.module.css";
import { AnimeImage } from "./ui/AnimeImage.tsx";

/** La portada pequeña de una Ficha. Sin `ficha`, el hueco de la que no hay. */
export function FichaCover({ ficha }: { ficha: { imageUrl: string | null } | null }) {
  return <span className={styles.cover}>{ficha && <AnimeImage url={ficha.imageUrl} />}</span>;
}
