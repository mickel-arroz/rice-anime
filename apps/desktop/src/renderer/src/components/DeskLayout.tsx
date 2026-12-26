import type { ReactNode, RefObject } from "react";
import styles from "./DeskLayout.module.css";
import { ThemeToggle } from "./ThemeToggle.tsx";
import { Button } from "./ui/Button.tsx";

interface DeskLayoutProps {
  /** Vuelve a "Estoy viendo", como dice el título. Sin él, el título es solo un texto. */
  onHome?: () => void;
  search: ReactNode;
  /** Estado de la conexión con la API. */
  connection: ReactNode;
  account: ReactNode;
  /** Franja de estado, bajo la cabecera. */
  strip?: ReactNode;
  /** A todo el ancho de la ventana, entre la franja y las columnas. */
  wide?: ReactNode;
  children: ReactNode;
  /** La columna principal, para llevar ahí el foco. */
  main?: RefObject<HTMLElement | null>;
  /** Columna derecha. En una ventana muy estrecha, va debajo de la principal. */
  aside: ReactNode;
  /** Pie fijo, siempre a la vista. */
  dock?: ReactNode;
  busy?: boolean;
}

/** Marco de la "Mesa única", igual mientras carga y cuando ya hay datos. */
export function DeskLayout(props: DeskLayoutProps) {
  const { onHome, search, connection, account, strip, wide, children } = props;
  const { main, aside, dock, busy = false } = props;
  return (
    <div className={styles.layout} aria-busy={busy}>
      <header className={styles.header}>
        <span className={`display ${styles.brand}`}>
          {onHome ? (
            <Button variant="plain" aria-label="rice-anime, ir a Estoy viendo" onClick={onHome}>
              rice-anime
            </Button>
          ) : (
            "rice-anime"
          )}
        </span>
        <search className={styles.search}>{search}</search>
        {connection}
        <ThemeToggle />
        {account}
      </header>
      {strip}
      {wide}
      <div className={styles.columns}>
        <main ref={main} tabIndex={-1} className={styles.main}>
          {children}
        </main>
        <aside className={styles.aside}>{aside}</aside>
      </div>
      {dock}
    </div>
  );
}
