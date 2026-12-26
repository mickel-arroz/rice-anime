import { useState } from "react";
import styles from "./AnimeImage.module.css";

/** Imagen de un Anime, que llena su contenedor. Si no hay o no carga, queda un fondo liso. */
export function AnimeImage({ url }: { url: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  return (
    <span className={styles.frame} aria-hidden="true">
      {url && url !== failedUrl && (
        <img
          className={styles.image}
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
        />
      )}
    </span>
  );
}
