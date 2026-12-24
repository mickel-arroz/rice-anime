import type { ReactNode } from "react";
import styles from "./StatusStrip.module.css";

export interface StripNotice {
  /** `action`: el Usuario tiene que hacer algo. `problem`: algo falló y la app se ocupa. */
  tone: "action" | "problem";
  title: string;
  /** Qué pasa después, o qué sigue funcionando. */
  detail: string;
}

interface StatusStripProps {
  /** El aviso más urgente, o `null` si todo está en orden. */
  notice: StripNotice | null;
  /** Botón con lo que el Usuario puede hacer. */
  action?: ReactNode;
}

/** La franja bajo la cabecera: el único sitio con lo que afecta a toda la app. */
export function StatusStrip({ notice, action }: StatusStripProps) {
  return (
    <div className={notice ? `${styles.strip} ${styles[notice.tone]}` : undefined}>
      {notice && <span className={styles.mark} aria-hidden="true" />}
      {/* Siempre está, aunque vacía: así los lectores de pantalla anuncian lo que aparezca. */}
      <p role="status" className={styles.text}>
        {notice && (
          <>
            <strong>{notice.title}</strong> <span>{notice.detail}</span>
          </>
        )}
      </p>
      {notice && action}
    </div>
  );
}

/** El botón de la franja: toma el color del aviso. */
export function StripButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.button} onClick={onClick}>
      {children}
    </button>
  );
}
