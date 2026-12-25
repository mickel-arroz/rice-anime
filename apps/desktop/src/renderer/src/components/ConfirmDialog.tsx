import { type ReactNode, useId } from "react";
import { useModal } from "../useModal.ts";
import { Button } from "./Button.tsx";
import styles from "./ConfirmDialog.module.css";

interface ConfirmDialogProps {
  title: string;
  /** Qué pasa si se confirma, en párrafos. */
  children: ReactNode;
  /** Los textos de los dos botones. */
  cancel: string;
  confirm: string;
  /** Lo que se confirma no se puede deshacer. */
  danger?: boolean;
  /** Ya se confirmó: hay que esperar a saber cómo termina. */
  isConfirming?: boolean;
  /** Ahora no se puede confirmar. */
  disabled?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** Una pregunta antes de hacer algo. El foco empieza en el botón de cancelar, y Escape también cancela. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const {
    title,
    children,
    cancel,
    confirm,
    danger,
    isConfirming = false,
    disabled = false,
  } = props;
  const { dialog, closeButton } = useModal(props.onClose);
  const id = useId();

  return (
    <dialog
      {...dialog}
      role="alertdialog"
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={(event) => {
        if (isConfirming) event.preventDefault();
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <div id={`${id}-text`} className={styles.text}>
        {children}
      </div>
      <div className={`${styles.actions} ${danger ? styles.danger : ""}`}>
        <Button {...closeButton} variant="secondary" disabled={isConfirming}>
          {cancel}
        </Button>
        <Button variant="outline" disabled={isConfirming || disabled} onClick={props.onConfirm}>
          {confirm}
        </Button>
      </div>
    </dialog>
  );
}
