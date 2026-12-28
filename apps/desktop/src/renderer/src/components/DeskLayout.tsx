import type { ReactNode, RefObject } from "react";
import styles from "./DeskLayout.module.css";
import { Marca } from "./Marca.tsx";
import { ThemeToggle } from "./ThemeToggle.tsx";
import { Button } from "./ui/Button.tsx";

interface DeskLayoutProps {
  /** Vuelve a "Estoy viendo", como dice la marca. Sin él, la marca no se pulsa. */
  onHome?: () => void;
  search: ReactNode;
  /** Estado de la conexión con la API. */
  connection: ReactNode;
  account: ReactNode;
  /** Franja de estado, bajo la cabecera. */
  strip?: ReactNode;
  /** Encima de la columna principal, y de borde a borde de ella. */
  above?: ReactNode;
  children: ReactNode;
  /** La columna principal, para llevar ahí el foco. */
  main?: RefObject<HTMLElement | null>;
  /** Columna derecha, desde la franja hasta el final. En una ventana muy estrecha, va debajo de la principal. */
  aside: ReactNode;
  /** Pie fijo, siempre a la vista. */
  dock?: ReactNode;
  busy?: boolean;
}

/** Marco de la "Mesa única", igual mientras carga y cuando ya hay datos. */
export function DeskLayout(props: DeskLayoutProps) {
  const { onHome, search, connection, account, strip, above, children } = props;
  const { main, aside, dock, busy = false } = props;
  return (
    <div className={styles.layout} aria-busy={busy}>
      <header className={styles.header}>
        <span className={styles.brand}>
          {onHome ? (
            <Button variant="plain" aria-label="rice-anime, ir a Estoy viendo" onClick={onHome}>
              <Marca size={36} />
            </Button>
          ) : (
            <Marca size={36} />
          )}
        </span>
        <search className={styles.search}>{search}</search>
        {connection}
        <ThemeToggle />
        {account}
      </header>
      {strip}
      <div className={styles.columns}>
        <div className={styles.center}>
          <div className={styles.above}>{above}</div>
          <main ref={main} tabIndex={-1} className={styles.main}>
            {children}
          </main>
        </div>
        <aside className={styles.aside}>{aside}</aside>
      </div>
      {dock}
    </div>
  );
}
