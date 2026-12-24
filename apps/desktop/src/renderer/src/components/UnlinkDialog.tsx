import { useState } from "react";
import { useModal } from "../useModal.ts";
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
  const { dialog, closeButton } = useModal(onClose);

  const confirm = async () => {
    setUnlinking(true);
    await onUnlink();
  };

  return (
    <dialog
      {...dialog}
      role="alertdialog"
      className={styles.dialog}
      aria-labelledby="unlink-title"
      aria-describedby="unlink-text"
      onCancel={(event) => {
        // Ya se pidió: hay que esperar a saber cómo termina.
        if (isUnlinking) event.preventDefault();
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
        <Button {...closeButton} variant="secondary" disabled={isUnlinking}>
          Cancelar
        </Button>
        <Button variant="outline" disabled={isUnlinking || offline} onClick={confirm}>
          Desvincular
        </Button>
      </div>
    </dialog>
  );
}
