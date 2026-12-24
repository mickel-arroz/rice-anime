import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Button } from "./Button.tsx";
import styles from "./SidePanel.module.css";

interface SidePanelProps {
  label: string;
  onClose: () => void;
  /** El pie, que coloca el botón "Cerrar". */
  footer: (closeButton: ReactNode) => ReactNode;
  children: ReactNode;
}

/**
 * Panel a la derecha, con lo demás detrás de un velo. Se cierra con "Cerrar", con Escape o pulsando
 * fuera. El `<dialog>` modal retiene el foco y, al cerrarse, lo devuelve a donde estaba.
 */
export function SidePanel({ label, onClose, footer, children }: SidePanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Si no, el foco inicial depende de si el contenido se puede desplazar.
    closeButton.current?.focus();
    // Al quitarlo de la página sin cerrarlo, el foco se perdería.
    return () => element?.close();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: con el teclado se cierra con Escape.
    <dialog
      ref={dialog}
      className={styles.panel}
      aria-label={label}
      onClose={(event) => {
        // En desarrollo, React lo cierra y lo vuelve a abrir al montarlo.
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        // El contenido cubre todo el panel: un clic en el propio `dialog` es en el velo.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={styles.content}>
        <div className={styles.body}>{children}</div>
        <footer className={styles.foot}>
          {footer(
            <Button ref={closeButton} variant="quiet" onClick={() => dialog.current?.close()}>
              Cerrar
            </Button>,
          )}
        </footer>
      </div>
    </dialog>
  );
}
