import { type SyntheticEvent, useLayoutEffect, useRef } from "react";

/**
 * Lo abre, y apunta lo que medía la barra de la página, que desaparece mientras haya uno abierto: `global.css` le
 * guarda el sitio. Con otro ya abierto, vale lo que se apuntó al abrir aquel.
 */
function showModal(dialog: HTMLDialogElement) {
  const page = document.documentElement;
  if (document.querySelector("dialog:modal")) return dialog.showModal();
  const width = () => page.getBoundingClientRect().width;
  const before = width();
  dialog.showModal();
  page.style.setProperty("--page-scrollbar", `${width() - before}px`);
}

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
    if (element) showModal(element);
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
