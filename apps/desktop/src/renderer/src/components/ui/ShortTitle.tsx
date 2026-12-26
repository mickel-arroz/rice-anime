import styles from "./ShortTitle.module.css";

/** El título de un Anime en 2 líneas como máximo. Entero, al pasar el ratón y para el lector de pantalla. */
export const ShortTitle = ({ children }: { children: string }) => (
  <span className={styles.title} title={children}>
    {children}
  </span>
);
