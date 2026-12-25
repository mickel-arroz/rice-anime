import { type ReactNode, type RefObject, useRef } from "react";
import { useFocusOnRemoval } from "../focus.ts";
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
  /** Botón con lo que el Usuario puede hacer, y un nombre distinto para cada uno. */
  action: { name: string; button: ReactNode } | null;
  /** Al final, siempre a la vista y sin anunciarse. Recibe el foco si se quita el botón que lo tenía. */
  aside: ReactNode;
  asideRef: RefObject<HTMLElement | null>;
}

/** Lo que cambia solo: los lectores de pantalla no lo anuncian cada vez, pero sí se puede leer. */
const changing = { "aria-live": "off" } as const;

/** La franja bajo la cabecera: el único sitio con lo que afecta a toda la app. */
export function StatusStrip({ notice, action, aside, asideRef }: StatusStripProps) {
  const isQuiet = notice?.tone === "quiet";
  return (
    <div className={`${styles.strip} ${notice ? styles[notice.tone] : ""}`}>
      {notice && <span className={styles.mark} aria-hidden="true" />}
      {/* Siempre está, aunque vacía: así los lectores de pantalla anuncian lo que aparezca. */}
      <p role="status" className={styles.text}>
        {notice && (
          <>
            {/* Lo que cambia de un aviso tranquilo va en el detalle, si lo tiene. */}
            <strong {...(isQuiet && !notice.detail && changing)}>{notice.title}</strong>
            {notice.detail && (
              <span {...((isQuiet || notice.tone === "busy") && changing)}> {notice.detail}</span>
            )}
          </>
        )}
      </p>
      {notice && action && (
        <Action key={action.name} next={asideRef}>
          {action.button}
        </Action>
      )}
      <div className={styles.aside}>{aside}</div>
    </div>
  );
}

/** El botón del aviso. Al quitarlo con el foco, lo recibe `next`. */
function Action({ next, children }: { next: RefObject<HTMLElement | null>; children: ReactNode }) {
  const action = useRef<HTMLDivElement>(null);
  useFocusOnRemoval(action, next);
  return (
    <div ref={action} className={styles.main}>
      {children}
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
