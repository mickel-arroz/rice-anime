import { createContext, type ReactNode, type RefObject, useContext } from "react";
import { Button } from "./Button.tsx";
import styles from "./SidePanel.module.css";
import { useModal } from "./useModal.ts";

interface CloseButtonProps {
  ref: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
}

const CloseButton = createContext<CloseButtonProps | null>(null);

interface SidePanelProps {
  label: string;
  onClose: () => void;
  /** Crece con la ventana. */
  isWide?: boolean;
  /** Un `SidePanelContent`, que puede cambiar por otro sin que el panel se cierre. */
  children: ReactNode;
}

/**
 * Panel a la derecha, con lo demás detrás de un velo. Se cierra con "Cerrar", con Escape o pulsando
 * fuera.
 */
export function SidePanel({ label, onClose, isWide, children }: SidePanelProps) {
  const { dialog, closeButton } = useModal(onClose);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: con el teclado se cierra con Escape.
    <dialog
      {...dialog}
      className={`${styles.panel} ${isWide ? styles.wide : ""}`}
      aria-label={label}
      onClick={(event) => {
        // El contenido cubre todo el panel: un clic en el propio `dialog` es en el velo.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <CloseButton value={closeButton}>{children}</CloseButton>
    </dialog>
  );
}

interface SidePanelContentProps {
  /** El pie. Recibe el botón "Cerrar", por si lo coloca. */
  footer: (closeButton: ReactNode) => ReactNode;
  /** Para llevar el foco al pie. */
  footRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/** Lo que llena un `SidePanel`: el contenido, que se desplaza, y su pie. */
export function SidePanelContent({ footer, footRef, children }: SidePanelContentProps) {
  const closeButton = useContext(CloseButton);
  return (
    <div className={styles.content}>
      <div className={styles.body}>{children}</div>
      <footer ref={footRef} tabIndex={-1} className={styles.foot}>
        {footer(
          <Button {...closeButton} variant="quiet">
            Cerrar
          </Button>,
        )}
      </footer>
    </div>
  );
}
