import { useState } from "react";
import styles from "./UnlinkDialog.module.css";
import { ConfirmDialog } from "./ui/ConfirmDialog.tsx";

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

  return (
    <ConfirmDialog
      title={`¿Desvincular ${name}?`}
      cancel="Cancelar"
      confirm="Desvincular"
      danger
      isConfirming={isUnlinking}
      disabled={offline}
      onClose={onClose}
      onConfirm={() => {
        setUnlinking(true);
        onUnlink();
      }}
    >
      <p>
        Se cierra la sesión en esa computadora y deja de recibir Descargas. No se borra ningún
        archivo, y su historial se conserva.
      </p>
      <p className={styles.more}>
        Si vuelves a entrar desde ella, contará como un Dispositivo nuevo.
      </p>
    </ConfirmDialog>
  );
}
