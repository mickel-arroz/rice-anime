import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "./Button.tsx";
import styles from "./UnlinkDialog.module.css";

interface UnlinkDialogProps {
  /** Nombre del Dispositivo. */
  name: string;
  offline: boolean;
  onClose: () => void;
  /** Termina cuando se desvinculó, o no se pudo. */
  onUnlink: () => Promise<void>;
}

/** Pregunta antes de desvincular un Dispositivo. Se sale con "Cancelar" o con Escape. */
export function UnlinkDialog({ name, offline, onClose, onUnlink }: UnlinkDialogProps) {
  const [isUnlinking, setUnlinking] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancelButton.current?.focus();
    // Al quitarlo de la página sin cerrarlo, el foco se perdería.
    return () => element?.close();
  }, []);

  const confirm = async () => {
    setUnlinking(true);
    await onUnlink();
  };

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      className={styles.dialog}
      aria-labelledby="unlink-title"
      aria-describedby="unlink-text"
      onCancel={(event) => {
        // Ya se pidió: hay que esperar a saber cómo termina.
        if (isUnlinking) event.preventDefault();
      }}
      onClose={(event) => {
        // En desarrollo, React lo cierra y lo vuelve a abrir al montarlo.
        if (!event.currentTarget.open) onClose();
      }}
    >
      <h2 id="unlink-title">¿Desvincular {name}?</h2>
      <div id="unlink-text" className={styles.text}>
        <p>
          Se cierra la sesión en esa computadora y deja de recibir Descargas. No se borra ningún
          archivo, y su historial se conserva.
        </p>
        <p className={styles.more}>
          Si vuelves a entrar desde ella, contará como un Dispositivo nuevo.
        </p>
      </div>
      <div className={styles.actions}>
        <Button
          ref={cancelButton}
          variant="secondary"
          disabled={isUnlinking}
          onClick={() => dialog.current?.close()}
        >
          Cancelar
        </Button>
        <Button variant="outline" disabled={isUnlinking || offline} onClick={confirm}>
          Desvincular
        </Button>
      </div>
    </dialog>
  );
}
