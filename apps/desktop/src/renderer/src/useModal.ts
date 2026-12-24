import { type SyntheticEvent, useLayoutEffect, useRef } from "react";

/**
 * Un `<dialog>` modal, abierto mientras está en la página: retiene el foco, que empieza en el botón
 * de cerrar, y al cerrarse lo devuelve a donde estaba. Se cierra con ese botón o con Escape.
 * Devuelve lo que lleva cada uno de los dos.
 */
export function useModal(onClose: () => void) {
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

  return {
    dialog: {
      ref: dialog,
      onClose: (event: SyntheticEvent<HTMLDialogElement>) => {
        // En desarrollo, React lo cierra y lo vuelve a abrir al montarlo.
        if (!event.currentTarget.open) onClose();
      },
    },
    closeButton: { ref: closeButton, onClick: () => dialog.current?.close() },
  };
}
