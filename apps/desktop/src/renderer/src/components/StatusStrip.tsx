import type { ReactNode } from "react";
import styles from "./StatusStrip.module.css";
import { Button } from "./ui/Button.tsx";

export interface StripNotice {
  /**
   * `action`: el Usuario tiene que hacer algo. `problem`: algo falló y la app se ocupa. `busy`: hay
   * una Revisión en curso, o la app se reinicia. `update`: hay una versión nueva, y puede esperar.
   * `quiet`: todo en orden.
   */
  tone: "action" | "problem" | "busy" | "update" | "quiet";
  title: string;
  /** Qué pasa después, qué sigue funcionando o por dónde va. */
  detail?: string;
}

interface StatusStripProps {
  /** El aviso más urgente, o `null` si todavía no hay nada que decir. */
  notice: StripNotice | null;
  /** Botón con lo que el Usuario puede hacer. */
  action?: ReactNode;
  /** Al final, siempre a la vista y sin anunciarse. */
  aside?: ReactNode;
}

/** Lo que cambia solo: los lectores de pantalla no lo anuncian cada vez, pero sí se puede leer. */
const changing = { "aria-live": "off" } as const;

/** La franja bajo la cabecera: el único sitio con lo que afecta a toda la app. */
export function StatusStrip({ notice, action, aside }: StatusStripProps) {
  return (
    <div className={`${styles.strip} ${notice ? styles[notice.tone] : ""}`}>
      {notice && <span className={styles.mark} aria-hidden="true" />}
      {/* Siempre está, aunque vacía: así los lectores de pantalla anuncian lo que aparezca. */}
      <p role="status" className={styles.text}>
        {notice && (
          <>
            <strong {...(notice.tone === "quiet" && changing)}>{notice.title}</strong>
            {notice.detail && (
              <span {...(notice.tone === "busy" && changing)}> {notice.detail}</span>
            )}
          </>
        )}
      </p>
      {notice && action}
      {aside && <small className={styles.aside}>{aside}</small>}
    </div>
  );
}

/** El botón de la franja: toma el color del aviso. */
export function StripButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <Button variant="inherit" onClick={onClick}>
      {children}
    </Button>
  );
}
