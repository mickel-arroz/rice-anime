import { type RefObject, useId } from "react";
import type { RevisarAhoraState } from "../revisar-ahora.ts";
import styles from "./RevisarAhora.module.css";
import { Button } from "./ui/Button.tsx";

interface RevisarAhoraProps extends RevisarAhoraState {
  /** Cuándo fue la última Revisión, o `null` si no se sabe. */
  last: string | null;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
}

/** "Revisar ahora", con la última Revisión y, si no se puede, por qué. Desactivado conserva el foco. */
export function RevisarAhora(props: RevisarAhoraProps) {
  const { isRevising, disabled, reason, last, buttonRef, onClick } = props;
  const reasonId = useId();
  return (
    <>
      <small className={styles.text}>
        {last && <span>{last}</span>}
        {reason && <span id={reasonId}>{reason}</span>}
      </small>
      <Button
        ref={buttonRef}
        variant="inherit"
        disabled={disabled}
        aria-describedby={reason ? reasonId : undefined}
        onClick={onClick}
      >
        {/* Los dos ocupan el mismo sitio: así no cambia de ancho. */}
        <span className={styles.labels}>
          <span className={isRevising ? styles.hidden : undefined}>Revisar ahora</span>
          <span className={isRevising ? undefined : styles.hidden}>Revisando</span>
        </span>
      </Button>
    </>
  );
}
