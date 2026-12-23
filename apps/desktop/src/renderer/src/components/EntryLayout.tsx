import type { ReactNode } from "react";
import styles from "./EntryLayout.module.css";
import { EpisodeGrid, EpisodeLegend } from "./EpisodeGrid.tsx";
import { ThemeToggle } from "./ThemeToggle.tsx";

interface EntryLayoutProps {
  children: ReactNode;
  /** Nota al pie del contenido. */
  footer?: ReactNode;
}

/** Marco de las pantallas previas al inicio: la cuadrícula a un lado y el contenido al otro. */
export function EntryLayout({ children, footer }: EntryLayoutProps) {
  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-label="Tus episodios">
        <p className={styles.caption}>
          Cada casilla es un Episodio. Los que se descargaron solos ya están en tu carpeta.
        </p>
        <EpisodeGrid />
        <EpisodeLegend />
      </section>
      <main className={styles.main}>
        <div className={styles.toolbar}>
          <ThemeToggle />
        </div>
        <div className={styles.content}>
          <h1 className={styles.title}>rice-anime</h1>
          {children}
        </div>
        {footer && <p className={styles.footer}>{footer}</p>}
      </main>
    </div>
  );
}
