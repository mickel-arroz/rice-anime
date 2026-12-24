import type { ReactNode } from "react";
import styles from "./DeskLayout.module.css";
import { ThemeToggle } from "./ThemeToggle.tsx";

interface DeskLayoutProps {
  search: ReactNode;
  /** Estado de la conexión con la API. */
  connection: ReactNode;
  account: ReactNode;
  /** Franja de estado, bajo la cabecera. */
  strip?: ReactNode;
  children: ReactNode;
  /** Columna derecha. Sin ella, la principal ocupa todo el ancho. */
  aside?: ReactNode;
  busy?: boolean;
}

/** Marco de la "Mesa única", igual mientras carga y cuando ya hay datos. */
export function DeskLayout(props: DeskLayoutProps) {
  const { search, connection, account, strip, children, aside, busy = false } = props;
  return (
    <div className={styles.layout} aria-busy={busy}>
      <header className={styles.header}>
        <span className={styles.brand}>rice-anime</span>
        <search className={styles.search}>{search}</search>
        {connection}
        <ThemeToggle />
        {account}
      </header>
      {strip}
      <div className={`${styles.columns} ${aside ? styles.withAside : ""}`}>
        <main className={styles.main}>{children}</main>
        {aside && <aside>{aside}</aside>}
      </div>
    </div>
  );
}
