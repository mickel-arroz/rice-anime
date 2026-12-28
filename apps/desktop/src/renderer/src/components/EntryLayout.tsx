import type { ReactNode } from "react";
import styles from "./EntryLayout.module.css";
import { EpisodioGrid, EpisodioLegend, WaitingEpisodioGrid } from "./EpisodioGrid.tsx";
import { Marca } from "./Marca.tsx";
import { ThemeToggle } from "./ThemeToggle.tsx";
import { UpdateNotice } from "./UpdateNotice.tsx";

interface EntryLayoutProps {
  children: ReactNode;
  /** Nota al pie del contenido. */
  footer?: ReactNode;
  /** Se espera algo de afuera de la app: la cuadrícula queda apagada. */
  waiting?: boolean;
}

/** Marco de las pantallas previas al inicio: la cuadrícula a un lado y el contenido al otro. */
export function EntryLayout({ children, footer, waiting = false }: EntryLayoutProps) {
  return (
    <div className={styles.layout}>
      <section
        className={`${styles.panel} ${waiting ? styles.waiting : ""}`}
        aria-label="Tus episodios"
      >
        <div className={styles.sample}>
          {waiting ? (
            <WaitingEpisodioGrid />
          ) : (
            <>
              <div className={styles.about}>
                <h2 className={styles.heading}>Tus Episodios llegan solos</h2>
                <p className={styles.caption}>
                  Cada casilla es un Episodio. Los que se descargaron solos ya están en tu carpeta.
                </p>
              </div>
              <EpisodioGrid />
              <EpisodioLegend />
            </>
          )}
        </div>
      </section>
      <main className={styles.main}>
        <div className={styles.toolbar}>
          <ThemeToggle />
        </div>
        <div className={styles.content}>
          <div className={styles.brand}>
            <Marca size={84} />
            <h1 className={styles.title}>rice-anime</h1>
          </div>
          {children}
          {/* Después: puede esperar, y no aparta lo que hace falta para entrar. */}
          <UpdateNotice />
          {footer && <p className={styles.footer}>{footer}</p>}
        </div>
      </main>
    </div>
  );
}
