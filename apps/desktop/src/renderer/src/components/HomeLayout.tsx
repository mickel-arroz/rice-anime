import type { ReactNode } from "react";
import styles from "./HomeLayout.module.css";
import { ThemeToggle } from "./ThemeToggle.tsx";

interface HomeLayoutProps {
  /** Estado de la conexión, en la cabecera. */
  connection: ReactNode;
  children: ReactNode;
  /** Tarjetas de la columna lateral. */
  aside: ReactNode;
  busy?: boolean;
}

/** Marco de la pantalla de inicio, igual mientras carga y cuando ya hay datos. */
export function HomeLayout({ connection, children, aside, busy = false }: HomeLayoutProps) {
  return (
    <div className={styles.layout} aria-busy={busy}>
      <header className={styles.header}>
        <span className={styles.brand}>rice-anime</span>
        <div className={styles.toolbar}>
          {connection}
          <ThemeToggle />
        </div>
      </header>
      <div className={styles.columns}>
        <main className={styles.main}>{children}</main>
        <aside className={styles.aside}>{aside}</aside>
      </div>
    </div>
  );
}
