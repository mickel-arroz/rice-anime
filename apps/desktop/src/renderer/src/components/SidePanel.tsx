import type { ReactNode } from "react";
import { useModal } from "../useModal.ts";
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
 * fuera.
 */
export function SidePanel({ label, onClose, footer, children }: SidePanelProps) {
  const { dialog, closeButton } = useModal(onClose);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: con el teclado se cierra con Escape.
    <dialog
      {...dialog}
      className={styles.panel}
      aria-label={label}
      onClick={(event) => {
        // El contenido cubre todo el panel: un clic en el propio `dialog` es en el velo.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={styles.content}>
        <div className={styles.body}>{children}</div>
        <footer className={styles.foot}>
          {footer(
            <Button {...closeButton} variant="quiet">
              Cerrar
            </Button>,
          )}
        </footer>
      </div>
    </dialog>
  );
}
