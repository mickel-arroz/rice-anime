import { type ReactNode, useEffect, useRef } from "react";
import styles from "./Notice.module.css";

interface NoticeProps {
  /** En negrita, sobre el texto. El de un fallo lleva el color de aviso. */
  title?: string;
  children: ReactNode;
  /** Algo falló: los lectores de pantalla lo anuncian sin esperar. */
  failure?: boolean;
  /** Sale por algo que el Usuario acaba de hacer: si no se ve entero, se desplaza hasta él. */
  reveal?: boolean;
  /** Se espera algo: agrega un punto que pulsa. */
  waiting?: boolean;
  /** Botón con lo que el Usuario puede hacer. */
  action?: ReactNode;
}

/** Aviso al Usuario; los lectores de pantalla lo anuncian al aparecer. */
export function Notice(props: NoticeProps) {
  const { title, children, failure = false, reveal = false, waiting = false, action } = props;
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reveal) notice.current?.scrollIntoView({ block: "nearest" });
  }, [reveal]);
  return (
    <div ref={notice} className={`${styles.notice} ${title && failure ? styles.problem : ""}`}>
      {waiting && <span className={styles.dot} aria-hidden="true" />}
      <p role={failure ? "alert" : "status"}>
        {title && <strong>{title}</strong>} {children}
      </p>
      {action}
    </div>
  );
}
