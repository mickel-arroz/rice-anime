import { type ComponentType, useState } from "react";
import type { DescargaEnCurso } from "../../../shared/descargas.ts";
import { restartText } from "../actualizaciones.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";

/** La Descarga en curso, si la hay, y cuánto lleva, si se sabe: reiniciar la detiene. */
export interface DescargaQueSeDetiene {
  current: DescargaEnCurso | null;
  percent: number | null;
}

interface RestartToUpdateProps {
  seDetiene: DescargaQueSeDetiene;
  /** El botón del sitio donde está. */
  button: ComponentType<{ children: string; onClick: () => void }>;
}

/**
 * "Reiniciar para actualizar". Pulsarlo ya es dar permiso; con una Descarga en curso se explica antes
 * qué le pasa, y hay que confirmarlo.
 */
export function RestartToUpdate({ seDetiene, button: ActionButton }: RestartToUpdateProps) {
  const [isAsking, setAsking] = useState(false);
  const restart = () => {
    setAsking(false);
    window.riceAnime.restartToUpdate();
  };
  return (
    <>
      <ActionButton onClick={seDetiene.current ? () => setAsking(true) : restart}>
        Reiniciar para actualizar
      </ActionButton>
      {isAsking && (
        <ConfirmDialog
          title="¿Reiniciar ahora?"
          cancel="Ahora no"
          confirm="Reiniciar ahora"
          onClose={() => setAsking(false)}
          onConfirm={restart}
        >
          <p>{restartText(seDetiene.current, seDetiene.percent)}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
